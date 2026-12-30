import type { AddressInfo } from 'node:net';
import type { Account, ClientToServerEvents, Reply, ServerToClientEvents, TableView } from '@poker/protocol';
import { io, type Socket } from 'socket.io-client';
import { buildApp } from '../src/app.ts';
import { memoryDatabase } from './memory.ts';

/** What the account routes answer with. Which fields are set depends on the outcome. */
interface Body {
  account: Account;
  error: string;
}

export type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

export async function startServer(options: { db?: ReturnType<typeof memoryDatabase>; pace?: number; authLimit?: number; visitLimit?: number; proxies?: number; webRoot?: string; siteHost?: string } = {}) {
  const db = options.db ?? memoryDatabase();
  const app = await buildApp({
    db, pace: options.pace ?? 0, authLimit: options.authLimit ?? 1000, visitLimit: options.visitLimit ?? 100_000,
    ...(options.proxies !== undefined && { proxies: options.proxies }), ...(options.webRoot && { webRoot: options.webRoot }), siteHost: options.siteHost,
  });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const clients: Client[] = [];

  const post = async (path: string, body: unknown, cookie?: string, headers: Record<string, string> = {}) => {
    const response = await fetch(url + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers },
      body: JSON.stringify(body),
    });
    const set = response.headers.get('set-cookie');
    return { status: response.status, body: (await response.json()) as Body, cookie: set?.split(';')[0], setCookie: set };
  };

  const register = async (username: string, password = 'correct horse') => {
    const reply = await post('/api/register', { username, password });
    if (reply.status !== 200) throw new Error(JSON.stringify(reply.body));
    return reply.cookie!;
  };

  const connect = async (cookie?: string, headers: Record<string, string> = {}): Promise<Client> => {
    const client: Client = io(url, {
      transports: ['websocket'], forceNew: true, reconnection: false,
      extraHeaders: { ...(cookie ? { cookie } : {}), ...headers },
    });
    clients.push(client);
    await new Promise<void>((resolve, reject) => {
      client.on('connect', resolve);
      client.on('connect_error', reject);
    });
    return client;
  };

  return {
    url, db, post, register, connect,
    get: async (path: string, cookie?: string) => {
      const response = await fetch(url + path, { headers: cookie ? { cookie } : {} });
      return { status: response.status, body: (await response.json()) as Body };
    },
    stop: async () => {
      for (const client of clients) client.disconnect();
      await app.close();
    },
  };
}

/** Sends a request and throws if the server refuses it. */
export async function ask<T extends object>(send: (ack: (reply: Reply<T>) => void) => void): Promise<T> {
  const reply = await new Promise<Reply<T>>((resolve) => send(resolve));
  if (!reply.ok) throw new Error(reply.error);
  return reply;
}

/** Collects every state a client gets, so a test can wait for one that fits. */
export function watch(client: Client) {
  const seen: TableView[] = [];
  const waiting: { test: (view: TableView) => boolean; resolve: (view: TableView) => void }[] = [];
  client.on('table:state', (view) => {
    seen.push(view);
    for (const entry of [...waiting]) {
      if (!entry.test(view)) continue;
      waiting.splice(waiting.indexOf(entry), 1);
      entry.resolve(view);
    }
  });
  return {
    seen,
    latest: () => seen.at(-1)!,
    /** Resolves with the next state that fits, or the latest one if it already does. */
    until: (test: (view: TableView) => boolean): Promise<TableView> => {
      const last = seen.at(-1);
      if (last && test(last)) return Promise.resolve(last);
      return new Promise((resolve) => waiting.push({ test, resolve }));
    },
  };
}
