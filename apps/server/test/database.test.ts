import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, internal } from '../convex/_generated/api.js';
import type { TableSnapshot } from '../src/table.ts';
import { memoryDatabase } from './memory.ts';

const DAY_MS = 24 * 60 * 60_000;

let db: ReturnType<typeof memoryDatabase>;
beforeEach(() => { db = memoryDatabase(); });
afterEach(() => { vi.useRealTimers(); });

const register = async (username: string) => (await db.mutation(api.accounts.register, { username, passwordHash: 'hash' }))!.id;

const state = (id: string, people: string[], stack = 1000): TableSnapshot => ({
  id,
  settings: { startingChips: 1000, smallBlind: 5, turnSeconds: 30 },
  hostId: people[0] ?? null,
  started: false,
  button: null,
  handNumber: 0,
  seats: [
    ...people.map((person) => ({ id: person, name: person, kind: 'human' as const, level: null, stack, away: false })),
    { id: 'bot:Tex', name: 'Tex', kind: 'bot', level: 'easy', stack, away: false },
    null,
  ],
});
const save = (code: string, people: string[], stack?: number) =>
  db.mutation(api.tables.save, { code, state: state(code, people, stack) });
const mine = (userId: string) => db.query(api.tables.mine, { userId });

describe('database functions', () => {
  it('refuses callers that do not know the secret', async () => {
    const secret = 'a guess';
    await expect(db.convex.query(api.health.check, { secret })).rejects.toThrow('SERVER_SECRET');
    await expect(db.convex.query(api.accounts.credentials, { username: 'annie', secret })).rejects.toThrow('SERVER_SECRET');
    await expect(db.convex.mutation(api.accounts.register, { username: 'annie', passwordHash: 'x', secret })).rejects.toThrow('SERVER_SECRET');
    expect(await db.query(api.accounts.credentials, { username: 'annie' })).toBeNull();
  });

  it('adds up the results of every hand', async () => {
    const [annie, doyle] = [await register('Annie'), await register('Doyle')];
    await db.mutation(api.accounts.recordHands, {
      records: [{ userId: annie, won: true, net: 300, payout: 600 }, { userId: doyle, won: false, net: -300, payout: 0 }],
    });
    await db.mutation(api.accounts.recordHands, { records: [{ userId: annie, won: true, net: 50, payout: 100 }] });
    expect((await db.query(api.accounts.account, { userId: annie }))?.stats)
      .toEqual({ handsPlayed: 2, handsWon: 2, biggestPot: 600, netChips: 350 });
    expect((await db.query(api.accounts.account, { userId: doyle }))?.stats)
      .toEqual({ handsPlayed: 1, handsWon: 0, biggestPot: 0, netChips: -300 });
  });

  it('finds the tables of a person, also after others come and go', async () => {
    await save('aaaaaa', ['annie']);
    await save('bbbbbb', ['annie', 'doyle']);
    expect(await mine('doyle')).toEqual(['bbbbbb']);
    expect(await mine('bot:Tex')).toEqual([]);

    await save('bbbbbb', ['annie', 'phil'], 750);
    expect(await mine('doyle')).toEqual([]);
    expect(await mine('phil')).toEqual(['bbbbbb']);
    expect((await mine('annie')).toSorted()).toEqual(['aaaaaa', 'bbbbbb']);
    expect((await db.query(api.tables.get, { code: 'bbbbbb' }))?.seats[0]?.stack).toBe(750);

    await db.mutation(api.tables.remove, { code: 'bbbbbb' });
    expect(await db.query(api.tables.get, { code: 'bbbbbb' })).toBeNull();
    expect(await mine('annie')).toEqual(['aaaaaa']);
    expect(await db.convex.run((ctx) => ctx.db.query('seats').collect())).toHaveLength(1);
  });

  it('offers the five tables used last', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const codes = ['aaaaaa', 'bbbbbb', 'cccccc', 'dddddd', 'eeeeee', 'ffffff'];
    for (const code of [...codes, 'aaaaaa']) {
      vi.setSystemTime(Date.now() + 1000);
      await save(code, ['annie']);
    }
    expect(await mine('annie')).toEqual(['aaaaaa', 'ffffff', 'eeeeee', 'dddddd', 'cccccc']);
  });

  it('deletes expired sessions and tables unused for a week, and nothing else', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const userId = await register('Annie');
    const now = Date.now();
    await db.mutation(api.accounts.openSession, { userId, tokenHash: 'short', expiresAt: now + DAY_MS });
    await db.mutation(api.accounts.openSession, { userId, tokenHash: 'long', expiresAt: now + 30 * DAY_MS });
    await save('oldold', [userId]);
    vi.setSystemTime(now + 5 * DAY_MS);
    await save('newnew', [userId]);
    vi.setSystemTime(now + 8 * DAY_MS);
    await db.convex.mutation(internal.cleanup.run, {});

    expect(await db.query(api.accounts.session, { tokenHash: 'short' })).toBeNull();
    expect((await db.query(api.accounts.session, { tokenHash: 'long' }))?.user.username).toBe('Annie');
    expect(await mine(userId)).toEqual(['newnew']);
    expect(await db.convex.run((ctx) => ctx.db.query('seats').collect())).toHaveLength(1);
  });
});
