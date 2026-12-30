import { createHash, randomBytes, scrypt, type ScryptOptions, timingSafeEqual } from 'node:crypto';
import {
  type Account, type CollectionPick, type Earned, type Feat, FEATS, has, HUNDRED, keyOf, type Look, lookOf, START_GOLD, wayTo,
} from '@poker/protocol';
import { api } from '../convex/_generated/api.js';
import type { Id } from '../convex/_generated/dataModel.js';
import type { Database } from './database.ts';

export interface User {
  id: string;
  username: string;
  /** What they picked. Left out for whoever has not picked anything yet. */
  look?: Partial<Record<keyof Look, string | undefined>>;
}

/** Someone whose password was just checked. The hash shows the database that it is still the same one. */
export interface Checked {
  user: User;
  passwordHash: string;
}

export interface HandRecord {
  userId: string;
  won: boolean;
  /** Chips won or lost in this hand. */
  net: number;
  payout: number;
  gold: number;
  /** Everything this hand fulfils. The database knows what they have done before. */
  feats: Feat[];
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
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** Ids travel through the game as plain text and only ever come from the database. */
const userId = (id: string) => id as Id<'users'>;

/** How many hands someone has to have won first. */
const WINS_FOR: Partial<Record<Feat, number>> = { hundred: HUNDRED };

const featsWithGold = (feats: readonly Feat[]) =>
  feats.map((id) => ({ id, gold: FEATS[id], ...(WINS_FOR[id] !== undefined && { wins: WINS_FOR[id] }) }));

export class Accounts {
  private readonly db: Database;
  private readonly decoy: Promise<string>;

  constructor(db: Database) {
    this.db = db;
    this.decoy = hashPassword(randomBytes(16).toString('hex'));
  }

  /** Returns null when the username is taken. Names that only differ in letter case count as the same. */
  async register(username: string, password: string): Promise<Checked | null> {
    const passwordHash = await hashPassword(password);
    const user = await this.db.mutation(api.accounts.register, { username, passwordHash });
    return user && { user, passwordHash };
  }

  async verify(username: string, password: string): Promise<Checked | null> {
    const found = await this.db.query(api.accounts.credentials, { username });
    // Checking a decoy keeps the response time the same whether or not the username exists.
    const valid = await matches(password, found?.passwordHash ?? (await this.decoy));
    return found && valid ? { user: { id: found.id, username: found.username }, passwordHash: found.passwordHash } : null;
  }

  /** Changes the password and signs out every session. Returns null if the current one is wrong. */
  async changePassword({ id, username }: User, current: string, next: string): Promise<Checked | null> {
    const known = await this.verify(username, current);
    if (!known) return null;
    const passwordHash = await hashPassword(next);
    const changed = await this.db.mutation(api.accounts.changePassword, { userId: userId(id), passwordHash, checked: known.passwordHash });
    return changed ? { user: known.user, passwordHash } : null;
  }

  /** Returns null if the password was changed since it was checked. */
  async openSession({ user, passwordHash }: Checked): Promise<{ token: string; maxAgeSeconds: number } | null> {
    const token = randomBytes(32).toString('base64url');
    const maxAgeSeconds = SESSION_DAYS * 24 * 60 * 60;
    const opened = await this.db.mutation(api.accounts.openSession, {
      userId: userId(user.id), tokenHash: hashToken(token), expiresAt: Date.now() + maxAgeSeconds * 1000, checked: passwordHash,
    });
    return opened ? { token, maxAgeSeconds } : null;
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
    if (!account) return null;
    const { username, createdAt, stats, gold, owned, feats, look } = account;
    return {
      username, createdAt: new Date(createdAt).toISOString(), stats,
      gold: gold ?? START_GOLD, owned, feats: feats.filter((feat): feat is Feat => Object.hasOwn(FEATS, feat)), look: lookOf(id, look),
    };
  }

  /** Stores the hands and returns what each player got for it, by id. */
  async recordHands(records: readonly HandRecord[]): Promise<ReadonlyMap<string, Earned>> {
    if (records.length === 0) return new Map();
    return earnedBy(await this.db.mutation(api.accounts.recordHands, {
      records: records.map(({ feats, ...record }) => ({ ...record, userId: userId(record.userId), feats: featsWithGold(feats) })),
      startGold: START_GOLD,
    }));
  }

  async recordFeat(id: string, feat: Feat): Promise<ReadonlyMap<string, Earned>> {
    return earnedBy(await this.db.mutation(api.accounts.recordFeats, { userId: userId(id), feats: featsWithGold([feat]), startGold: START_GOLD }));
  }

  /** Pays for something and puts it on. Buying it twice, for example with a double click, costs nothing. */
  async buy(id: string, { kind, item }: CollectionPick): Promise<'bought' | 'poor' | 'not for sale'> {
    const price = wayTo(kind, item);
    if (typeof price !== 'number') return 'not for sale';
    const paid = await this.db.mutation(api.accounts.buy, { userId: userId(id), key: keyOf(kind, item), price, startGold: START_GOLD, kind, item });
    return paid ? 'bought' : 'poor';
  }

  /** Puts on something that is already there. Returns false for anything else. */
  async wear(id: string, { kind, item }: CollectionPick): Promise<boolean> {
    const account = await this.account(id);
    if (!account || !has(account, kind, item)) return false;
    await this.db.mutation(api.accounts.wear, { userId: userId(id), kind, item });
    return true;
  }
}

const earnedBy = (rewards: readonly { userId: string; gold: number; total: number; feats: string[] }[]): ReadonlyMap<string, Earned> =>
  new Map(rewards.map(({ userId: id, gold, total, feats }) => [id, { gold, total, feats: feats as Feat[] }]));
