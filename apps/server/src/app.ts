import { existsSync } from 'node:fs';
import { join } from 'node:path';
import fastifyCookie from '@fastify/cookie';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { changePasswordSchema, loginSchema, pickSchema, registerSchema } from '@poker/protocol';
import { problems } from '@poker/protocol/messages';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import type { ZodType } from 'zod';
import { api } from '../convex/_generated/api.js';
import { Accounts, type Checked, type User } from './accounts.ts';
import type { Database } from './database.ts';
import { Limiter } from './limiter.ts';
import { isEasyToGuess } from './passwords.ts';
import { attachSockets } from './sockets.ts';
import { Tables } from './tables.ts';

export interface AppOptions {
  db: Database;
  /** Folder with the built website. Left out in development, where Vite serves it. */
  webRoot?: string;
  /** The only address people should see, such as `poker.example.com`. Links to any other one lead here. */
  siteHost?: string | undefined;
  /** Sends cookies over HTTPS only. */
  secure?: boolean;
  /** Number of proxies in front of the server, needed to rate limit by the real address. */
  proxies?: number;
  /** Sign-in and sign-up attempts allowed per address and minute, and sign-in attempts per account and minute. */
  authLimit?: number;
  /** Anything else that needs the database without an account, and new connections, per address and minute. */
  visitLimit?: number;
  pace?: number;
}

export const SESSION_COOKIE = 'session';
/** How long the server believes that the database is there. Anyone can ask, and not every question should reach it. */
const HEALTH_MS = 10_000;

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
  const { db, webRoot, siteHost, secure = false, proxies = 0, authLimit = 10, visitLimit = 120, pace = 1 } = options;
  const app = Fastify({ bodyLimit: 16 * 1024, requestTimeout: 30_000, trustProxy: (_address, hop) => hop < proxies });
  const accounts = new Accounts(db);
  const tables = new Tables(db, accounts, pace);

  await app.register(fastifyCookie);
  await app.register(fastifyRateLimit, { global: false });

  app.addHook('onRequest', async (request, reply) => {
    if (request.method !== 'GET' && !isSameOrigin(request.headers.origin, request.headers.host)) {
      return reply.code(403).send({ error: problems.foreignOrigin });
    }
    // The health check comes in under a name of its own, so the API answers everywhere.
    if (siteHost && request.headers.host !== siteHost && request.url.startsWith('/') && !request.url.startsWith('/api/')) {
      // Browsers would otherwise remember this forever, even if the game moves again.
      return reply.header('cache-control', 'no-cache').redirect(`https://${siteHost}${request.url}`, 301);
    }
  });
  app.addHook('onSend', async (request, reply) => {
    if (request.url.startsWith('/api/')) reply.header('cache-control', 'no-store');
    reply.header('content-security-policy', CONTENT_SECURITY_POLICY);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'same-origin');
    if (secure) reply.header('strict-transport-security', 'max-age=31536000');
  });
  app.setErrorHandler((error: { statusCode?: number; message: string }, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status === 429) return reply.code(429).send({ error: problems.attempts });
    if (status < 500) return reply.code(status).send({ error: problems.unreadable });
    console.error(`${request.method} ${request.url} failed:`, error);
    return reply.code(500).send({ error: problems.failed });
  });

  const userOf = (request: FastifyRequest): Promise<User | null> => accounts.userForSession(request.cookies[SESSION_COOKIE]);
  const cookie = { path: '/', httpOnly: true, sameSite: 'lax', secure } as const;

  const parse = <T>(schema: ZodType<T>, request: FastifyRequest, reply: FastifyReply): T | null => {
    const result = schema.safeParse(request.body);
    if (result.success) return result.data;
    reply.code(400).send({ error: result.error.issues[0]?.message ?? problems.invalidInput });
    return null;
  };

  const signIn = async (checked: Checked, reply: FastifyReply) => {
    const session = await accounts.openSession(checked);
    if (!session) return reply.code(401).send({ error: problems.credentials });
    reply.setCookie(SESSION_COOKIE, session.token, { ...cookie, maxAge: session.maxAgeSeconds });
    return { account: await accounts.account(checked.user.id) };
  };

  const limited = { config: { rateLimit: { max: authLimit, timeWindow: '1 minute' } } };
  const visiting = { config: { rateLimit: { max: visitLimit, timeWindow: '1 minute' } } };
  /** Guessing one account's password from many addresses is no faster than from one. */
  const guesses = new Limiter(authLimit, 60_000);

  let healthAt = 0;
  let health: Promise<unknown> = Promise.resolve();
  app.get('/api/health', async () => {
    if (Date.now() - healthAt > HEALTH_MS) {
      healthAt = Date.now();
      health = db.query(api.health.check, {});
    }
    await health;
    return { ok: true };
  });

  app.get('/api/me', visiting, async (request) => {
    const user = await userOf(request);
    return { account: user && (await accounts.account(user.id)) };
  });

  app.post('/api/register', limited, async (request, reply) => {
    const input = parse(registerSchema, request, reply);
    if (!input) return reply;
    if (isEasyToGuess(input.password, input.username)) return reply.code(400).send({ error: problems.easyPassword });
    const added = await accounts.register(input.username, input.password);
    if (!added) return reply.code(409).send({ error: problems.taken });
    return signIn(added, reply);
  });

  app.post('/api/login', limited, async (request, reply) => {
    const input = parse(loginSchema, request, reply);
    if (!input) return reply;
    if (!guesses.allows(input.username.toLowerCase())) return reply.code(429).send({ error: problems.attempts });
    const found = await accounts.verify(input.username, input.password);
    if (!found) return reply.code(401).send({ error: problems.credentials });
    return signIn(found, reply);
  });

  app.post('/api/password', limited, async (request, reply) => {
    const user = await userOf(request);
    if (!user) return reply.code(401).send({ error: problems.signIn });
    const input = parse(changePasswordSchema, request, reply);
    if (!input) return reply;
    if (isEasyToGuess(input.next, user.username)) return reply.code(400).send({ error: problems.easyPassword });
    if (!guesses.allows(user.username.toLowerCase())) return reply.code(429).send({ error: problems.attempts });
    const changed = await accounts.changePassword(user, input.current, input.next);
    if (!changed) return reply.code(401).send({ error: problems.password });
    sockets.disconnectUser(user.id);
    return signIn(changed, reply);
  });

  const picking = { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } };

  /** Answers with the new account and shows the change to everyone at the same table. */
  const dressed = async ({ id }: User) => {
    const user = { account: await accounts.account(id) };
    if (user.account) sockets.dress(id, user.account);
    return user;
  };

  app.post('/api/collection/buy', picking, async (request, reply) => {
    const user = await userOf(request);
    if (!user) return reply.code(401).send({ error: problems.signIn });
    const pick = parse(pickSchema, request, reply);
    if (!pick) return reply;
    const outcome = await accounts.buy(user.id, pick);
    if (outcome !== 'bought') return reply.code(409).send({ error: outcome === 'poor' ? problems.poor : problems.notForSale });
    return dressed(user);
  });

  app.post('/api/collection/wear', picking, async (request, reply) => {
    const user = await userOf(request);
    if (!user) return reply.code(401).send({ error: problems.signIn });
    const pick = parse(pickSchema, request, reply);
    if (!pick) return reply;
    if (!(await accounts.wear(user.id, pick))) return reply.code(409).send({ error: problems.notYours });
    return dressed(user);
  });

  app.post('/api/logout', visiting, async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) {
      await accounts.closeSession(token);
      sockets.disconnectSession(token);
    }
    reply.clearCookie(SESSION_COOKIE, cookie);
    return { ok: true };
  });

  if (webRoot && existsSync(webRoot)) {
    const [assets, sounds] = [join(webRoot, 'assets/'), join(webRoot, 'sounds/')];
    await app.register(fastifyStatic, {
      root: webRoot,
      preCompressed: true,
      setHeaders: (reply, path) => {
        // Names in the assets folder change with their content. Sounds keep theirs, but they hardly ever change.
        const keep = path.startsWith(assets) ? 'public, max-age=31536000, immutable' : path.startsWith(sounds) ? 'public, max-age=86400' : 'no-cache';
        reply.header('cache-control', keep);
      },
    });
    app.setNotFoundHandler((request, reply) => {
      const isPage = request.method === 'GET' && !request.url.startsWith('/api/') && !/\.\w+$/.test(request.url.split('?')[0]!);
      return isPage ? reply.sendFile('index.html') : reply.code(404).send({ error: problems.missing });
    });
  }

  const sockets = attachSockets(app.server, accounts, tables, { proxies, visitLimit });
  app.addHook('preClose', async () => {
    await sockets.close();
    await tables.close();
  });
  return app;
}
