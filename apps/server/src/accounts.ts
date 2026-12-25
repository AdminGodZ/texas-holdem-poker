import { createHash, randomBytes, scrypt, type ScryptOptions, timingSafeEqual } from 'node:crypto';
import type { Account } from '@poker/protocol';
import { api } from '../convex/_generated/api.js';
import type { Id } from '../convex/_generated/dataModel.js';
import type { Database } from './database.ts';

export interface User {
  id: string;
  username: string;
}

export interface HandRecord {
  userId: string;
  won: boolean;
  /** Chips won or lost in this hand. */
  net: number;
  payout: number;
}

const SESSION_DAYS = 30;
const KEY_LENGTH = 32;
const COST: ScryptOptions = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

const derive = (password: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, COST, (error, key) => (error ? reject(error) : resolve(key)));
  });

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}:${(await derive(password, salt)).toString('base64')}`;
}

async function matches(password: string, stored: string): Promise<boolean> {
  const [salt = '', key = ''] = stored.split(':');
  const expected = Buffer.from(key, 'base64');
  const actual = await derive(password, Buffer.from(salt, 'base64'));
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}

/** Only a hash of the session token is stored, so a leaked database does not hand out sessions. */
const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** Ids travel through the game as plain text and only ever come from the database. */
const userId = (id: string) => id as Id<'users'>;

export class Accounts {
  private readonly db: Database;
  private readonly decoy: Promise<string>;

  constructor(db: Database) {
    this.db = db;
    this.decoy = hashPassword(randomBytes(16).toString('hex'));
  }

  /** Returns null when the username is taken. Names that only differ in letter case count as the same. */
  async register(username: string, password: string): Promise<User | null> {
    return this.db.mutation(api.accounts.register, { username, passwordHash: await hashPassword(password) });
  }

  async verify(username: string, password: string): Promise<User | null> {
    const found = await this.db.query(api.accounts.credentials, { username });
    // Checking a decoy keeps the response time the same whether or not the username exists.
    const valid = await matches(password, found?.passwordHash ?? (await this.decoy));
    return found && valid ? { id: found.id, username: found.username } : null;
  }

  /** Changes the password and signs out every session. */
  async changePassword(user: User, current: string, next: string): Promise<boolean> {
    if (!(await this.verify(user.username, current))) return false;
    await this.db.mutation(api.accounts.changePassword, { userId: userId(user.id), passwordHash: await hashPassword(next) });
    return true;
  }

  async openSession(id: string): Promise<{ token: string; maxAgeSeconds: number }> {
    const token = randomBytes(32).toString('base64url');
    const maxAgeSeconds = SESSION_DAYS * 24 * 60 * 60;
    await this.db.mutation(api.accounts.openSession, {
      userId: userId(id), tokenHash: hashToken(token), expiresAt: Date.now() + maxAgeSeconds * 1000,
    });
    return { token, maxAgeSeconds };
  }

  async closeSession(token: string): Promise<void> {
    await this.db.mutation(api.accounts.closeSession, { tokenHash: hashToken(token) });
  }

  async userForSession(token: string | undefined): Promise<User | null> {
    if (!token) return null;
    const session = await this.db.query(api.accounts.session, { tokenHash: hashToken(token) });
    return session && session.expiresAt > Date.now() ? session.user : null;
  }

  async account(id: string): Promise<Account | null> {
    const account = await this.db.query(api.accounts.account, { userId: userId(id) });
    return account && { ...account, createdAt: new Date(account.createdAt).toISOString() };
  }

  async recordHands(records: readonly HandRecord[]): Promise<void> {
    if (records.length === 0) return;
    await this.db.mutation(api.accounts.recordHands, {
      records: records.map((record) => ({ ...record, userId: userId(record.userId) })),
    });
  }
}
