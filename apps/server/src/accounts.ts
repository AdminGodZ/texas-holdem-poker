import { createHash, randomBytes, scrypt, type ScryptOptions, timingSafeEqual } from 'node:crypto';
import type { Account } from '@poker/protocol';
import type { Db } from './db.ts';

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

const isDuplicate = (error: unknown): boolean => (error as { code?: string } | null)?.code === '23505';

export class Accounts {
  private readonly db: Db;
  private readonly decoy: Promise<string>;

  constructor(db: Db) {
    this.db = db;
    this.decoy = hashPassword(randomBytes(16).toString('hex'));
  }

  /** Returns null when the username is taken. Names that only differ in letter case count as the same. */
  async register(username: string, password: string): Promise<User | null> {
    const hash = await hashPassword(password);
    try {
      const [user] = await this.db.query<User>(
        'insert into users (username, username_key, password_hash) values ($1, $2, $3) returning id, username',
        [username, username.toLowerCase(), hash],
      );
      return user ?? null;
    } catch (error) {
      if (isDuplicate(error)) return null;
      throw error;
    }
  }

  async verify(username: string, password: string): Promise<User | null> {
    const [row] = await this.db.query<User & { password_hash: string }>(
      'select id, username, password_hash from users where username_key = $1',
      [username.toLowerCase()],
    );
    // Checking a decoy keeps the response time the same whether or not the username exists.
    const valid = await matches(password, row?.password_hash ?? (await this.decoy));
    return row && valid ? { id: row.id, username: row.username } : null;
  }

  /** Changes the password and signs out every session. */
  async changePassword(user: User, current: string, next: string): Promise<boolean> {
    if (!(await this.verify(user.username, current))) return false;
    await this.db.query('update users set password_hash = $2 where id = $1', [user.id, await hashPassword(next)]);
    await this.db.query('delete from sessions where user_id = $1', [user.id]);
    return true;
  }

  async openSession(userId: string): Promise<{ token: string; maxAgeSeconds: number }> {
    const token = randomBytes(32).toString('base64url');
    await this.db.query('delete from sessions where expires_at < now()');
    await this.db.query(
      `insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '${SESSION_DAYS} days')`,
      [hashToken(token), userId],
    );
    return { token, maxAgeSeconds: SESSION_DAYS * 24 * 60 * 60 };
  }

  async closeSession(token: string): Promise<void> {
    await this.db.query('delete from sessions where token_hash = $1', [hashToken(token)]);
  }

  async userForSession(token: string | undefined): Promise<User | null> {
    if (!token) return null;
    const [user] = await this.db.query<User>(
      `select u.id, u.username from sessions s join users u on u.id = s.user_id
       where s.token_hash = $1 and s.expires_at > now()`,
      [hashToken(token)],
    );
    return user ?? null;
  }

  async account(userId: string): Promise<Account | null> {
    const [row] = await this.db.query<{
      username: string; created_at: Date; hands_played: number; hands_won: number; biggest_pot: number; net_chips: string;
    }>('select username, created_at, hands_played, hands_won, biggest_pot, net_chips from users where id = $1', [userId]);
    if (!row) return null;
    return {
      username: row.username,
      createdAt: new Date(row.created_at).toISOString(),
      stats: {
        handsPlayed: row.hands_played,
        handsWon: row.hands_won,
        biggestPot: row.biggest_pot,
        netChips: Number(row.net_chips),
      },
    };
  }

  async recordHands(records: readonly HandRecord[]): Promise<void> {
    for (const record of records) {
      await this.db.query(
        `update users set hands_played = hands_played + 1, hands_won = hands_won + $2,
           biggest_pot = greatest(biggest_pot, $3), net_chips = net_chips + $4 where id = $1`,
        [record.userId, record.won ? 1 : 0, record.payout, record.net],
      );
    }
  }
}
