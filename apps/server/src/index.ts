import { fileURLToPath } from 'node:url';
import { api } from '../convex/_generated/api.js';
import { buildApp } from './app.ts';
import { openDatabase } from './database.ts';

const production = process.env.NODE_ENV === 'production';
const dev = !production && process.argv.includes('--dev');
const { CONVEX_URL: url, SERVER_SECRET: secret } = process.env;

if (!url || !secret) {
  console.error('Set CONVEX_URL and SERVER_SECRET so the server can reach its Convex database. The README explains how.');
  process.exit(1);
}

const local = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

const db = openDatabase(url, secret);
// Stops here if the address or secret is wrong, instead of failing for the first player.
await db.query(api.health.check, {});
const app = await buildApp({
  db,
  ...(!dev && { webRoot: local('../../web/dist') }),
  siteHost: process.env.SITE_HOST,
  secure: production,
  proxies: Number(process.env.PROXIES ?? (production ? 1 : 0)),
  pace: Number(process.env.GAME_PACE ?? 1),
  authLimit: Number(process.env.AUTH_LIMIT ?? 10),
});

// In development only Vite has a fixed port. Keep the API on a free, private loopback port.
const address = await app.listen(dev
  ? { port: 0, host: '127.0.0.1' }
  : { port: Number(process.env.PORT ?? 3000), host: process.env.HOST ?? '0.0.0.0' });
const web = dev ? await (await import('../../web/dev.ts')).serveWeb(address, process.argv.includes('--open')) : null;
if (!web) console.log(`Texas Hold'em Poker is running on ${address}`);

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    Promise.all([web?.close(), app.close()])
      .then(
        () => process.exit(0),
        (error: unknown) => {
          console.error('Could not shut down cleanly:', error);
          process.exit(1);
        },
      );
  });
}
