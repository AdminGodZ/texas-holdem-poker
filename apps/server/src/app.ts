import { existsSync } from 'node:fs';
import { join } from 'node:path';
import fastifyCookie from '@fastify/cookie';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { changePasswordSchema, loginSchema, registerSchema } from '@poker/protocol';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import type { ZodType } from 'zod';
import { Accounts, type User } from './accounts.ts';
import type { Db } from './db.ts';
import { attachSockets } from './sockets.ts';
import { Tables } from './tables.ts';

export interface AppOptions {
  db: Db;
  /** Folder with the built website. Left out in development, where Vite serves it. */
  webRoot?: string;
  /** Sends cookies over HTTPS only. */
  secure?: boolean;
  /** Number of proxies in front of the server, needed to rate limit by the real address. */
  proxies?: number;
  /** Sign-in and sign-up attempts allowed per address and minute. */
  authLimit?: number;
  pace?: number;
}

export const SESSION_COOKIE = 'session';

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** Browsers send an origin with every POST and socket request. It has to be this site. */
export const isSameOrigin = (origin: string | undefined, host: string | undefined): boolean => {
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
};

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const { db, webRoot, secure = false, proxies = 0, authLimit = 10, pace = 1 } = options;
  const app = Fastify({ bodyLimit: 16 * 1024, trustProxy: (_address, hop) => hop < proxies });
  const accounts = new Accounts(db);
  const tables = new Tables(db, accounts, pace);

  await app.register(fastifyCookie);
  await app.register(fastifyRateLimit, { global: false });

  app.addHook('onRequest', async (request, reply) => {
    if (request.method !== 'GET' && !isSameOrigin(request.headers.origin, request.headers.host)) {
      return reply.code(403).send({ error: 'This request did not come from the game.' });
    }
  });
  app.addHook('onSend', async (_request, reply) => {
    reply.header('content-security-policy', CONTENT_SECURITY_POLICY);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'same-origin');
    if (secure) reply.header('strict-transport-security', 'max-age=31536000');
  });
  app.setErrorHandler((error: { statusCode?: number; message: string }, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status === 429) return reply.code(429).send({ error: 'Too many attempts. Wait a minute and try again.' });
    if (status < 500) return reply.code(status).send({ error: 'That request could not be read.' });
    console.error(`${request.method} ${request.url} failed:`, error);
    return reply.code(500).send({ error: 'Something broke on our side. Try again.' });
  });

  const userOf = (request: FastifyRequest): Promise<User | null> => accounts.userForSession(request.cookies[SESSION_COOKIE]);
  const cookie = { path: '/', httpOnly: true, sameSite: 'lax', secure } as const;

  const parse = <T>(schema: ZodType<T>, request: FastifyRequest, reply: FastifyReply): T | null => {
    const result = schema.safeParse(request.body);
    if (result.success) return result.data;
    reply.code(400).send({ error: result.error.issues[0]?.message ?? 'Check what you typed and try again.' });
    return null;
  };

  const signIn = async (user: User, reply: FastifyReply) => {
    const { token, maxAgeSeconds } = await accounts.openSession(user.id);
    reply.setCookie(SESSION_COOKIE, token, { ...cookie, maxAge: maxAgeSeconds });
    return { account: await accounts.account(user.id) };
  };

  const limited = { config: { rateLimit: { max: authLimit, timeWindow: '1 minute' } } };

  app.get('/api/health', async () => {
    await db.query('select 1');
    return { ok: true };
  });

  app.get('/api/me', async (request) => {
    const user = await userOf(request);
    return { account: user && (await accounts.account(user.id)) };
  });

  app.post('/api/register', limited, async (request, reply) => {
    const input = parse(registerSchema, request, reply);
    if (!input) return reply;
    const user = await accounts.register(input.username, input.password);
    if (!user) return reply.code(409).send({ error: 'That username is taken. Try another one.' });
    return signIn(user, reply);
  });

  app.post('/api/login', limited, async (request, reply) => {
    const input = parse(loginSchema, request, reply);
    if (!input) return reply;
    const user = await accounts.verify(input.username, input.password);
    if (!user) return reply.code(401).send({ error: 'Username or password is wrong.' });
    return signIn(user, reply);
  });

  app.post('/api/password', limited, async (request, reply) => {
    const user = await userOf(request);
    if (!user) return reply.code(401).send({ error: 'Sign in first.' });
    const input = parse(changePasswordSchema, request, reply);
    if (!input) return reply;
    if (!(await accounts.changePassword(user, input.current, input.next))) {
      return reply.code(401).send({ error: 'Your current password is wrong.' });
    }
    sockets.disconnectUser(user.id);
    return signIn(user, reply);
  });

  app.post('/api/logout', async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) await accounts.closeSession(token);
    reply.clearCookie(SESSION_COOKIE, cookie);
    return { ok: true };
  });

  if (webRoot && existsSync(webRoot)) {
    await app.register(fastifyStatic, {
      root: webRoot,
      setHeaders: (reply, path) => {
        const hashed = path.startsWith(join(webRoot, 'assets'));
        reply.header('cache-control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
    app.setNotFoundHandler((request, reply) => {
      const isPage = request.method === 'GET' && !request.url.startsWith('/api/') && !/\.\w+$/.test(request.url);
      return isPage ? reply.sendFile('index.html') : reply.code(404).send({ error: 'Not found.' });
    });
  }

  const sockets = attachSockets(app.server, accounts, tables);
  app.addHook('preClose', async () => {
    await sockets.close();
    await tables.close();
  });
  return app;
}
