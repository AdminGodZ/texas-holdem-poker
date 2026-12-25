import { readdirSync } from 'node:fs';
import { convexTest } from 'convex-test';
import schema from '../convex/schema.ts';
import { withSecret } from '../src/database.ts';

const folder = new URL('../convex/', import.meta.url);
const files = ['_generated/api.js', ...readdirSync(folder).filter((name) => /^\w+\.ts$/.test(name))];
const modules = Object.fromEntries(
  files.map((name) => [`../convex/${name}`, () => import(new URL(name, folder).href) as Promise<unknown>]),
);

/** Runs the functions in `convex/` inside this process with an empty database, so tests need no network. */
export function memoryDatabase() {
  const secret = 'only for tests';
  process.env.SERVER_SECRET = secret;
  const convex = convexTest(schema, modules);
  const database = withSecret({
    query: (fn, args) => convex.query(fn, args),
    mutation: (fn, args) => convex.mutation(fn, args),
  }, secret);
  return { ...database, convex };
}
