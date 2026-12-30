import { join } from 'node:path';
import { buildApp } from '../apps/server/src/app.ts';
import { memoryDatabase } from '../apps/server/test/memory.ts';

/** The real server for browser tests, sped up and with a database that is gone when it stops. */
const app = await buildApp({
  db: memoryDatabase(),
  webRoot: join(import.meta.dirname, '../apps/web/dist'),
  pace: 0.1,
  authLimit: 1000,
  visitLimit: 100_000,
});
await app.listen({ port: Number(process.env.PORT) });
process.on('SIGTERM', () => void app.close().then(() => process.exit(0)));
