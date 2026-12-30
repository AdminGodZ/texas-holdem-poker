import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CreateTable, OpenTable } from '@poker/protocol';
import { api } from '../convex/_generated/api.js';
import { Accounts } from '../src/accounts.ts';
import { withSecret } from '../src/database.ts';
import { isEasyToGuess } from '../src/passwords.ts';
import { Table, type TableSnapshot } from '../src/table.ts';
import { Tables } from '../src/tables.ts';
import { ask, type Client, startServer, watch } from './helpers.ts';
import { memoryDatabase } from './memory.ts';
import { ann, ben, onState, settings, setup } from './table-setup.ts';

const password = 'correct horse';
const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const stop of stops.splice(0)) await stop();
});
const start = async (options?: Parameters<typeof startServer>[0]) => {
  const server = await startServer(options);
  stops.push(server.stop);
  return server;
};
const empty: CreateTable = { bots: [], startingChips: 1000, smallBlind: 5, turnSeconds: 15, rising: false, startNow: false };
const create = async (client: Client) => (await ask<{ tableId: string }>((ack) => client.emit('table:create', empty, ack))).tableId;
const enter = (client: Client, tableId: string) => ask((ack) => client.emit('table:enter', { tableId }, ack));
const gone = (client: Client) => new Promise<void>((resolve) => client.on('disconnect', () => { resolve(); }));

describe('passwords', () => {
  it.each(['password', 'Passwort1!', '12345678', '87654321', 'aaaaaaaa', 'qwertz123', '1q2w3e4r', 'Annie123', 'annie_99', 'Schalke04!'])('does not take %s', (easy) => {
    expect(isEasyToGuess(easy, 'Annie_99')).toBe(true);
  });

  it.each(['correct horse', 'saloon doors 42', 'Tr0mpete-im-Keller', '83920174', 'my password is long'])('takes %s', (good) => {
    expect(isEasyToGuess(good, 'Annie_99')).toBe(false);
  });

  it('says so when signing up and when changing it', async () => {
    const server = await start();
    const reply = await server.post('/api/register', { username: 'charlie', password: 'charlie1' });
    expect(reply).toMatchObject({ status: 400, body: { error: expect.stringContaining('too easy') as string } });
    const cookie = await server.register('charlie');
    expect((await server.post('/api/password', { current: password, next: 'password1' }, cookie)).status).toBe(400);
    expect((await server.post('/api/login', { username: 'charlie', password })).status).toBe(200);
  });

  it('cannot be guessed faster from many addresses, or through the password change', async () => {
    const server = await start({ authLimit: 5, proxies: 1 });
    const from = (i: number) => ({ 'x-forwarded-for': `203.0.113.${i}` });
    const victim = await server.post('/api/register', { username: 'Victim', password });
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await server.post('/api/login', { username: i % 2 ? 'victim' : 'VICTIM', password: 'a guess' }, undefined, from(i))).status);
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
    expect((await server.post('/api/password', { current: 'a guess', next: 'taken over now' }, victim.cookie, from(9))).status).toBe(429);
    // Everybody else can still sign in, and whoever is signed in stays signed in.
    expect((await server.post('/api/login', { username: 'someone', password }, undefined, from(9))).status).toBe(401);
    expect((await server.get('/api/me', victim.cookie)).body.account.username).toBe('Victim');
  });
});

describe('sessions', () => {
  it('end for open connections too when someone signs out, but not on their other devices', async () => {
    const server = await start();
    const here = await server.register('leaver');
    const there = (await server.post('/api/login', { username: 'leaver', password })).cookie;
    const [tab, other] = [await server.connect(here), await server.connect(there)];
    const closed = gone(tab);
    await server.post('/api/logout', {}, here);
    await closed;
    expect(other.connected).toBe(true);
    await expect(server.connect(here)).rejects.toThrow('signed-out');
  });

  it('cannot slip through while the password is being changed', async () => {
    const memory = memoryDatabase();
    let hold: Promise<void> | null = null;
    let looked = () => {};
    const db: typeof memory = {
      ...memory,
      // The answer to a session check is on its way for longer than the password change takes.
      query: async (fn, args) => {
        const answer = await memory.query(fn, args);
        if (hold && 'tokenHash' in args) { looked(); await hold; }
        return answer;
      },
    };
    const server = await start({ db });
    const cookie = await server.register('changer');
    let release = () => {};
    const asked = new Promise<void>((resolve) => { looked = resolve; });
    hold = new Promise((resolve) => { release = resolve; });
    const slow = server.connect(cookie);
    await asked;
    hold = null;
    expect((await server.post('/api/password', { current: password, next: 'brand new words' }, cookie)).status).toBe(200);
    release();
    const client = await slow.catch(() => null);
    if (client?.connected) await gone(client);
    await expect(server.connect(cookie)).rejects.toThrow('signed-out');
  });

  it('need the password that is stored at that very moment', async () => {
    const accounts = new Accounts(memoryDatabase());
    const old = (await accounts.register('racer', password))!;
    expect(await accounts.changePassword(old.user, password, 'brand new words')).not.toBeNull();
    // Someone who had the old password checked just before the change is too late.
    expect(await accounts.openSession(old)).toBeNull();
  });

  it('are limited, so that all of them can always be ended', async () => {
    const db = memoryDatabase();
    const accounts = new Accounts(db);
    const login = (await accounts.register('hoarder', password))!;
    const tokens = [];
    for (let i = 0; i < 25; i++) tokens.push((await accounts.openSession(login))!.token);
    expect(await db.convex.run((ctx) => ctx.db.query('sessions').collect())).toHaveLength(20);
    expect(await accounts.userForSession(tokens.at(0))).toBeNull();
    expect((await accounts.userForSession(tokens.at(-1)))?.username).toBe('hoarder');
  });
});

describe('the database', () => {
  it('is out of reach for floods of requests', async () => {
    const memory = memoryDatabase();
    let calls = 0;
    const db: typeof memory = {
      ...memory,
      query: (fn, args) => { calls++; return memory.query(fn, args); },
      mutation: (fn, args) => { calls++; return memory.mutation(fn, args); },
    };
    const server = await start({ db, visitLimit: 5 });
    for (let i = 0; i < 30; i++) expect((await fetch(`${server.url}/api/health`)).status).toBe(200);
    expect(calls).toBe(1);
    calls = 0;
    for (let i = 0; i < 20; i++) {
      await server.get('/api/me', `session=made-up-${i}`);
      await server.post('/api/logout', {}, `session=made-up-${i}`);
      await server.connect(`session=made-up-${i}`).catch(() => {});
    }
    expect(calls).toBe(15);
  });

  it('keeps its secret out of error messages', async () => {
    const quote = (_fn: unknown, args: Record<string, unknown>) => Promise.reject(new Error(`Not supported: ${JSON.stringify(args)}`));
    const db = withSecret({ query: quote, mutation: quote }, 'hush hush');
    const failure = await db.query(api.accounts.credentials, { username: 'annie' }).then(() => null, (error: unknown) => error);
    const { message, stack } = failure as Error;
    expect(message).toContain('annie');
    expect(`${message} ${stack}`).not.toContain('hush hush');
  });
});

describe('one person', () => {
  it('cannot collect tables that others made', async () => {
    const server = await start();
    const [maker, collector] = [await server.connect(await server.register('maker')), await server.connect(await server.register('collector'))];
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push(await create(maker));
    for (const id of ids) await enter(collector, id);
    await enter(maker, ids[0]!);
    await ask((ack) => maker.emit('table:leave', ack));
    const sixth = await create(maker);
    await expect(enter(collector, sixth)).rejects.toThrow('five tables');
    // The ones they already have still open.
    await enter(collector, ids[1]!);
    expect((await ask<{ tables: OpenTable[] }>((ack) => collector.emit('tables:mine', ack))).tables).toHaveLength(5);
  });

  it('shares one message limit and a few connections between all their windows', async () => {
    const server = await start();
    const cookie = await server.register('Mallory');
    const tries = await Promise.allSettled(Array.from({ length: 14 }, () => server.connect(cookie)));
    const open = tries.flatMap((t) => (t.status === 'fulfilled' ? [t.value] : []));
    expect(open).toHaveLength(10);
    const answers = await Promise.allSettled(Array.from({ length: 60 }, (_, i) => ask((ack) => open[i % 10]!.emit('tables:mine', ack))));
    expect(answers.filter((a) => a.status === 'fulfilled')).toHaveLength(40);
  });
});

it('makes room for new tables by storing the ones nobody is at', async () => {
  const db = memoryDatabase();
  const tables = new Tables(db, new Accounts(db), 1);
  const listener = onState(() => {});
  const ids = Array.from({ length: 500 }, (_, i) => tables.create({ id: `p${i}`, username: `Player${i}` }, empty).id);
  (await tables.get(ids[0]!))!.enter({ id: 'p0', username: 'Player0' }, listener);
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
  expect(tables.create(ann, empty).has('ann')).toBe(true);
  expect((await tables.get(ids[1]!))?.has('p1')).toBe(true);
  await tables.close();
});

const seat = ({ id, username }: typeof ann, stack = 1000) => ({ id, name: username, kind: 'human', level: null, stack, away: false }) as const;
const table = (hooks: ReturnType<typeof setup>['hooks'], more: Partial<TableSnapshot> = {}) =>
  new Table({ id: 'aaaaaa', settings, hostId: 'ann', started: false, button: null, handNumber: 0, seats: [seat(ann), seat(ben)], ...more }, hooks);

it('closes only the one table where something went wrong', async () => {
  vi.useFakeTimers();
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { hooks, failed } = setup();
  let broken = false;
  const game = table({ ...hooks, handFinished: () => { if (broken) throw new Error('a bug'); } });
  const closed = vi.fn();
  game.enter(ann, { ...onState(() => {}), closed });
  game.enter(ben, onState(() => {}));
  game.start('ann');
  broken = true;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(failed).toHaveBeenCalledOnce();
  expect(closed).toHaveBeenCalledExactlyOnceWith('Something broke on our side. Try again.');
  expect(log).toHaveBeenCalledOnce();
});

it('does not let the host win a pot by removing someone', async () => {
  const server = await start();
  const [host, guest] = [await server.connect(await server.register('Host')), await server.connect(await server.register('Guest'))];
  const seen = watch(host);
  const id = await create(host);
  await enter(host, id);
  await enter(guest, id);
  await ask((ack) => host.emit('table:start', ack));
  const view = await seen.until((v) => Boolean(v.hand?.turn));
  const them = view.seats.findIndex((s) => s?.name === 'Guest');
  await expect(ask((ack) => host.emit('table:remove-seat', { seat: them }, ack))).rejects.toThrow('still in this hand');
  expect(seen.latest().seats[them]?.hand?.folded).toBe(false);
});
