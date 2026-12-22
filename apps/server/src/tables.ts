import { randomInt } from 'node:crypto';
import type { CreateTable, OpenTable } from '@poker/protocol';
import type { Accounts, User } from './accounts.ts';
import type { Db } from './db.ts';
import { Table, TableError, type TableHooks, type TableSnapshot } from './table.ts';

/** Leaves out letters and digits that look alike, since codes get read out loud. */
const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const ID_LENGTH = 6;
const MAX_TABLES = 500;
const MAX_TABLES_PER_USER = 5;
const UNLOAD_AFTER_MS = 10 * 60_000;
const KEEP_DAYS = 7;

/** Keeps live tables in memory and a copy of each in the database, so a restart does not end games. */
export class Tables {
  private readonly db: Db;
  private readonly accounts: Accounts;
  private readonly pace: number;
  private readonly live = new Map<string, Table>();
  /** Writes per table run one after another, so an older state can never overwrite a newer one. */
  private readonly writes = new Map<string, Promise<unknown>>();
  private readonly sweeper: NodeJS.Timeout;

  constructor(db: Db, accounts: Accounts, pace: number) {
    this.db = db;
    this.accounts = accounts;
    this.pace = pace;
    this.sweeper = setInterval(() => this.sweep(), 60_000);
    this.sweeper.unref();
  }

  create(host: User, input: CreateTable): Table {
    const own = [...this.live.values()].filter((table) => table.has(host.id)).length;
    if (own >= MAX_TABLES_PER_USER) throw new TableError('You are already at five tables. Leave one first.');
    if (this.live.size >= MAX_TABLES) throw new TableError('All tables are busy right now. Try again in a few minutes.');
    let id: string;
    do {
      id = Array.from({ length: ID_LENGTH }, () => ID_ALPHABET[randomInt(ID_ALPHABET.length)]).join('');
    } while (this.live.has(id));

    const { bots, startNow, ...settings } = input;
    if (startNow && bots.length === 0) throw new TableError('Add at least one bot to start right away.');
    const table = Table.create(id, host, settings, bots, this.hooks(id));
    if (startNow) table.start(host.id);
    this.live.set(id, table);
    return table;
  }

  async get(id: string): Promise<Table | null> {
    const live = this.live.get(id);
    if (live) return live;
    await this.writes.get(id);
    const [row] = await this.db.query<{ state: TableSnapshot }>('select state from poker_tables where id = $1', [id]);
    // Another request may have loaded the table while this one was waiting.
    const loaded = this.live.get(id);
    if (loaded || !row) return loaded ?? null;
    const table = new Table(row.state, this.hooks(id));
    this.live.set(id, table);
    return table;
  }

  async mine(user: User): Promise<OpenTable[]> {
    const rows = await this.db.query<{ id: string }>(
      `select id from poker_tables where state -> 'seats' @> $1::jsonb order by updated_at desc limit 5`,
      [JSON.stringify([{ id: user.id }])],
    );
    const tables = await Promise.all(rows.map((row) => this.get(row.id)));
    return tables.filter((table) => table?.has(user.id)).map((table) => (table!).summary());
  }

  /** Stops all games and waits until everything is stored. */
  async close(): Promise<void> {
    clearInterval(this.sweeper);
    for (const table of this.live.values()) table.close();
    this.live.clear();
    await Promise.all(this.writes.values());
  }

  private hooks(id: string): TableHooks {
    return {
      randomInt: (max) => randomInt(max),
      pace: this.pace,
      save: (snapshot) =>
        this.write(id, () =>
          this.db.query(
            `insert into poker_tables (id, state) values ($1, $2)
             on conflict (id) do update set state = excluded.state, updated_at = now()`,
            [id, JSON.stringify(snapshot)],
          ),
        ),
      handFinished: (records) => {
        this.accounts.recordHands(records).catch((error: unknown) => console.error('Could not save hand results:', error));
      },
      empty: () => {
        this.live.delete(id);
        this.write(id, () => this.db.query('delete from poker_tables where id = $1', [id]));
      },
    };
  }

  private write(id: string, run: () => Promise<unknown>): void {
    const next = (this.writes.get(id) ?? Promise.resolve())
      .then(run)
      .catch((error: unknown) => console.error(`Could not save table ${id}:`, error))
      .finally(() => {
        if (this.writes.get(id) === next) this.writes.delete(id);
      });
    this.writes.set(id, next);
  }

  private sweep(): void {
    for (const [id, table] of this.live) {
      if (table.idleFor() < UNLOAD_AFTER_MS) continue;
      table.close();
      this.live.delete(id);
    }
    this.db
      .query(`delete from poker_tables where updated_at < now() - interval '${KEEP_DAYS} days'`)
      .catch((error: unknown) => console.error('Could not clean up old tables:', error));
  }
}
