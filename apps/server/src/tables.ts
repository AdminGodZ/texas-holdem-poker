import { randomInt } from 'node:crypto';
import type { CreateTable, Earned, OpenTable } from '@poker/protocol';
import { problems } from '@poker/protocol/messages';
import { api } from '../convex/_generated/api.js';
import type { Accounts, User } from './accounts.ts';
import type { Database } from './database.ts';
import { Table, TableError, type TableHooks, type TableSnapshot } from './table.ts';

/** Leaves out letters and digits that look alike, since codes get read out loud. */
const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const ID_LENGTH = 6;
const MAX_TABLES = 500;
const MAX_TABLES_PER_USER = 5;
const UNLOAD_AFTER_MS = 10 * 60_000;

/** Keeps live tables in memory and a copy of each in the database, so a restart does not end games. */
export class Tables {
  private readonly db: Database;
  private readonly accounts: Accounts;
  private readonly pace: number;
  private readonly live = new Map<string, Table>();
  /** Writes per table run one after another, so an older state can never overwrite a newer one. */
  private readonly writes = new Map<string, Promise<unknown>>();
  private readonly sweeper: NodeJS.Timeout;

  constructor(db: Database, accounts: Accounts, pace: number) {
    this.db = db;
    this.accounts = accounts;
    this.pace = pace;
    this.sweeper = setInterval(() => this.unload(UNLOAD_AFTER_MS), 60_000);
    this.sweeper.unref();
  }

  create(host: User, input: CreateTable): Table {
    this.checkRoom(host.id);
    // Tables without anyone connected can make room. They are stored and come back when someone opens them.
    if (this.live.size >= MAX_TABLES) this.unload(1);
    if (this.live.size >= MAX_TABLES) throw new TableError(problems.busy);
    let id: string;
    do {
      id = Array.from({ length: ID_LENGTH }, () => ID_ALPHABET[randomInt(ID_ALPHABET.length)]).join('');
    } while (this.live.has(id));

    const { bots, names, startNow, venue, ...settings } = input;
    if (startNow && bots.length === 0) throw new TableError(problems.noBot);
    const table = Table.create(id, host, settings, bots, this.hooks(id), venue, names);
    if (startNow) table.start(host.id);
    this.live.set(id, table);
    return table;
  }

  /** Throws if someone already sits at as many tables as one person may. */
  checkRoom(userId: string): void {
    const own = [...this.live.values()].filter((table) => table.has(userId)).length;
    if (own >= MAX_TABLES_PER_USER) throw new TableError(problems.tooMany);
  }

  async get(id: string): Promise<Table | null> {
    const live = this.live.get(id);
    if (live) return live;
    await this.stored(id);
    const state = await this.db.query(api.tables.get, { code: id });
    // Another request may have loaded the table while this one was waiting.
    const loaded = this.live.get(id);
    if (loaded || !state) return loaded ?? null;
    const table = new Table(state as TableSnapshot, this.hooks(id));
    this.live.set(id, table);
    return table;
  }

  async mine(user: User): Promise<OpenTable[]> {
    const codes = await this.db.query(api.tables.mine, { userId: user.id });
    const tables = await Promise.all(codes.map((code) => this.get(code)));
    return tables.flatMap((table) => (table?.has(user.id) ? [table.summary()] : []));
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
      save: (state) => this.write(id, () => this.db.mutation(api.tables.save, { code: id, state })),
      handFinished: (records) => this.write(id, async () => this.tellEarned(id, await this.accounts.recordHands(records))),
      feat: (userId, feat) => this.write(id, async () => this.tellEarned(id, await this.accounts.recordFeat(userId, feat))),
      empty: () => {
        this.live.delete(id);
        this.write(id, () => this.db.mutation(api.tables.remove, { code: id }));
      },
      failed: () => { this.live.delete(id); },
    };
  }

  private tellEarned(id: string, earned: ReadonlyMap<string, Earned>): void {
    for (const [userId, reward] of earned) this.live.get(id)?.tellEarned(userId, reward);
  }

  /** Someone put on something else, and everyone at their tables should see it. */
  dress(user: User): void {
    for (const table of this.live.values()) table.dress(user);
  }

  /** Resolves once everything that happened at a table so far is in the database. */
  async stored(id: string): Promise<void> {
    await this.writes.get(id);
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

  /** Unloads tables nobody has been connected to for a while. Convex deletes the stored copies later, see `convex/cleanup.ts`. */
  private unload(idleMs: number): void {
    for (const [id, table] of this.live) {
      if (table.idleFor() < idleMs) continue;
      table.close();
      this.live.delete(id);
    }
  }
}
