import { fileURLToPath } from 'node:url';
import { buildApp } from './app.ts';
import { openDb } from './db.ts';

const production = process.env.NODE_ENV === 'production';
const dev = !production && process.argv.includes('--dev');
const url = process.env.DATABASE_URL;

if (production && !url) {
  console.error('Set DATABASE_URL to a Postgres database. Without one, accounts would be lost on every deploy.');
  process.exit(1);
}

const local = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

const db = await openDb({ url, dataDir: process.env.DATA_DIR ?? local('../.data/postgres') });
const app = await buildApp({
  db,
  ...(!dev && { webRoot: local('../../web/dist') }),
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
      .then(() => db.close())
      .then(
        () => process.exit(0),
        (error: unknown) => {
          console.error('Could not shut down cleanly:', error);
          process.exit(1);
        },
      );
  });
}
