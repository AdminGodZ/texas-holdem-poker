import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export interface Db {
  query<Row>(sql: string, params?: unknown[]): Promise<Row[]>;
  close(): Promise<void>;
}

const SCHEMA = [
  `create table if not exists users (
    id uuid primary key default gen_random_uuid(),
    username text not null,
    username_key text not null unique,
    password_hash text not null,
    created_at timestamptz not null default now(),
    hands_played integer not null default 0,
    hands_won integer not null default 0,
    biggest_pot integer not null default 0,
    net_chips bigint not null default 0
  )`,
  `create table if not exists sessions (
    token_hash text primary key,
    user_id uuid not null references users (id) on delete cascade,
    expires_at timestamptz not null
  )`,
  'create index if not exists sessions_user_id on sessions (user_id)',
  `create table if not exists poker_tables (
    id text primary key,
    state jsonb not null,
    updated_at timestamptz not null default now()
  )`,
];

/**
 * Connects to Postgres when a URL is given. Without one it runs Postgres inside this process,
 * stored in `dataDir`, or in memory when that is left out.
 */
export async function openDb(options: { url?: string | undefined; dataDir?: string | undefined }): Promise<Db> {
  const db = options.url ? await connect(options.url) : await embedded(options.dataDir);
  for (const statement of SCHEMA) await db.query(statement);
  return db;
}

async function connect(url: string): Promise<Db> {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  // Without a listener, a dropped idle connection would crash the process.
  pool.on('error', (error) => console.error('Lost a database connection:', error.message));
  return {
    query: async <Row>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as Row[],
    close: () => pool.end(),
  };
}

async function embedded(dataDir?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dataDir) mkdirSync(dirname(dataDir), { recursive: true });
  const db = await PGlite.create(dataDir);
  return {
    query: async <Row>(sql: string, params: unknown[] = []) => (await db.query<Row>(sql, params)).rows,
    close: () => db.close(),
  };
}
