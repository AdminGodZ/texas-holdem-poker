import { fileURLToPath } from 'node:url';
import { buildApp } from './app.ts';
import { openDb } from './db.ts';

const production = process.env.NODE_ENV === 'production';
const url = process.env.DATABASE_URL;

if (production && !url) {
  console.error('Set DATABASE_URL to a Postgres database. Without one, accounts would be lost on every deploy.');
  process.exit(1);
}

const local = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

const db = await openDb({ url, dataDir: process.env.DATA_DIR ?? local('../.data/postgres') });
const app = await buildApp({
  db,
  webRoot: local('../../web/dist'),
  secure: production,
  proxies: Number(process.env.PROXIES ?? (production ? 1 : 0)),
  pace: Number(process.env.GAME_PACE ?? 1),
  authLimit: Number(process.env.AUTH_LIMIT ?? 10),
});

const port = Number(process.env.PORT ?? 3000);
await app.listen({ port, host: process.env.HOST ?? '0.0.0.0' });
console.log(`Texas Hold'em Poker is running on http://localhost:${port}`);

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    app
      .close()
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
