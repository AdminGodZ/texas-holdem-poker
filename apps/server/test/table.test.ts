import type { BotLevel } from '@poker/engine';
import type { CreateTable, TableView } from '@poker/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ask, type Client, startServer, watch } from './helpers.ts';

let server: Awaited<ReturnType<typeof startServer>>;
let people = 0;
beforeAll(async () => { server = await startServer(); });
afterAll(async () => { await server.stop(); await server.db.close(); });

const settings = (bots: BotLevel[], startNow: boolean): CreateTable => ({
  bots, startNow, startingChips: 1000, smallBlind: 10, turnSeconds: 30,
});

const person = async (on = server) => {
  const name = `player${++people}`;
  const cookie = await on.register(name);
  const client = await on.connect(cookie);
  return { name, cookie, client, table: watch(client) };
};

const create = async (client: Client, input: CreateTable): Promise<string> => {
  const { tableId } = await ask<{ tableId: string }>((ack) => client.emit('table:create', input, ack));
  await ask((ack) => client.emit('table:enter', { tableId }, ack));
  return tableId;
};
const enter = (client: Client, tableId: string) => ask((ack) => client.emit('table:enter', { tableId }, ack));

const callOrCheck = async (client: Client, view: TableView) => {
  const type = view.you.legal?.canCheck ? 'check' : 'call';
  await ask((ack) => client.emit('table:act', { turnId: view.hand?.turn?.id ?? 0, action: { type } }, ack));
};

describe('table', () => {
  it('plays hand after hand against bots and records the results', async () => {
    const me = await person();
    await create(me.client, settings(['easy', 'medium', 'hard'], true));
    let answered = 0;
    while ((me.table.latest().hand?.number ?? 0) < 6) {
      const view = await me.table.until((v) => (v.you.legal !== null && (v.hand?.turn?.id ?? 0) > answered) || v.you.outOfChips);
      if (view.you.outOfChips) {
        await ask((ack) => me.client.emit('table:rebuy', ack));
        await me.table.until((v) => !v.you.outOfChips);
        continue;
      }
      answered = view.hand?.turn?.id ?? 0;
      await callOrCheck(me.client, view);
    }
    const finished = me.table.seen.filter((v) => v.hand?.result);
    expect(finished.length).toBeGreaterThanOrEqual(5);
    const { stats } = (await server.get('/api/me', me.cookie)).body.account;
    expect(stats.handsPlayed).toBeGreaterThanOrEqual(4);
  });

  it('plays with two friends and a bot, and never sends hidden cards', async () => {
    const [host, friend] = [await person(), await person()];
    const id = await create(host.client, settings(['easy'], false));
    expect((await host.table.until(() => true)).phase).toBe('lobby');
    await enter(friend.client, id);
    await expect(ask((ack) => friend.client.emit('table:start', ack))).rejects.toThrow('Only the host');
    await ask((ack) => host.client.emit('table:start', ack));

    const answered = { host: 0, friend: 0 };
    const playUntil = async (who: 'host' | 'friend', hands: number) => {
      const p = who === 'host' ? host : friend;
      for (;;) {
        const view = await p.table.until(
          (v) => (v.hand?.number ?? 0) > hands || v.you.outOfChips || (v.you.legal !== null && (v.hand?.turn?.id ?? 0) > answered[who]),
        );
        if ((view.hand?.number ?? 0) > hands) return;
        if (view.you.outOfChips) {
          await ask((ack) => p.client.emit('table:rebuy', ack)).catch(() => {});
          await p.table.until((v) => !v.you.outOfChips);
          continue;
        }
        answered[who] = view.hand?.turn?.id ?? 0;
        await callOrCheck(p.client, view);
      }
    };
    await Promise.all([playUntil('host', 5), playUntil('friend', 5)]);

    let hidden = 0;
    for (const view of [...host.table.seen, ...friend.table.seen]) {
      expect(JSON.stringify(view)).not.toMatch(/"deck"|"hole"/);
      if (!view.hand || view.hand.runout || view.hand.result) continue;
      for (const seat of view.seats) {
        if (!seat?.hand || seat.seat === view.you.seat) continue;
        expect(seat.hand.cards.every((card) => card === null)).toBe(true);
        hidden += seat.hand.cards.length;
      }
    }
    expect(hidden).toBeGreaterThan(10);
  });

  it('refuses actions out of turn, twice for one turn, or against the rules', async () => {
    const [a, b] = [await person(), await person()];
    const id = await create(a.client, settings([], false));
    await enter(b.client, id);
    await ask((ack) => a.client.emit('table:start', ack));
    const first = await Promise.race([a, b].map((p) => p.table.until((v) => v.you.legal !== null).then((view) => ({ p, view }))));
    const other = first.p === a ? b : a;
    const turnId = first.view.hand?.turn?.id ?? 0;
    const act = (client: Client, action: object, turn = turnId) =>
      ask((ack) => client.emit('table:act', { turnId: turn, action: action as { type: 'check' } }, ack));

    await expect(act(other.client, { type: 'call' })).rejects.toThrow('not your turn');
    await expect(act(first.p.client, { type: 'check' })).rejects.toThrow('bet to call');
    await expect(act(first.p.client, { type: 'raise', to: 100000 })).rejects.toThrow('Raise to between');
    await expect(act(first.p.client, { type: 'raise', to: -5 })).rejects.toThrow();
    await act(first.p.client, { type: 'call' });
    await expect(act(first.p.client, { type: 'call' })).rejects.toThrow('not your turn');
  });

  it('gives a friend the seat of a bot when the table is full of bots', async () => {
    const [host, friend] = [await person(), await person()];
    const id = await create(host.client, settings(Array<BotLevel>(7).fill('easy'), false));
    await enter(friend.client, id);
    const view = await friend.table.until((v) => v.you.seat !== null);
    expect(view.seats.filter((s) => s?.kind === 'human')).toHaveLength(2);
    expect(view.seats.filter((s) => s?.kind === 'bot')).toHaveLength(6);
  });

  it('lets a ninth person watch and gives them the next free seat', async () => {
    const group = await Promise.all(Array.from({ length: 9 }, () => person()));
    const [host, second] = group as [(typeof group)[0], (typeof group)[0]];
    const last = group.at(-1)!;
    const id = await create(host.client, settings([], false));
    for (const p of group.slice(1)) await enter(p.client, id);
    const watching = await last.table.until((v) => v.you.queue !== null);
    expect(watching.you).toMatchObject({ seat: null, queue: 1, legal: null });
    expect(watching.watching).toBe(1);
    await ask((ack) => second.client.emit('table:leave', ack));
    expect((await last.table.until((v) => v.you.seat !== null)).you.queue).toBeNull();
  });

  it('shows reactions to everyone, but only allowed ones', async () => {
    const [host, friend] = [await person(), await person()];
    const id = await create(host.client, settings([], false));
    await enter(friend.client, id);
    const seen = new Promise((resolve) => friend.client.on('table:reaction', resolve));
    await ask((ack) => host.client.emit('table:react', { reaction: '👏' }, ack));
    expect(await seen).toEqual({ seat: 0, reaction: '👏' });
    const rude = { reaction: 'something rude' } as unknown as { reaction: '👏' };
    await expect(ask((ack) => host.client.emit('table:react', rude, ack))).rejects.toThrow();
  });

  it('lets the host add and remove players, and passes the role on', async () => {
    const [host, friend, third] = [await person(), await person(), await person()];
    const id = await create(host.client, settings([], false));
    await enter(friend.client, id);
    await enter(third.client, id);
    await expect(ask((ack) => friend.client.emit('table:add-bot', { seat: 5, level: 'easy' }, ack))).rejects.toThrow('Only the host');
    const seat = host.table.latest().seats.findIndex((s) => s?.name === third.name);
    const closed = new Promise((resolve) => third.client.on('table:closed', resolve));
    await ask((ack) => host.client.emit('table:remove-seat', { seat }, ack));
    expect(await closed).toContain('removed');
    await ask((ack) => host.client.emit('table:leave', ack));
    expect((await friend.table.until((v) => v.you.isHost)).seats.filter(Boolean)).toHaveLength(1);
    await ask((ack) => friend.client.emit('table:leave', ack));
    await expect(enter(friend.client, id)).rejects.toThrow('does not exist');
  });

  it('only closes the table someone was removed from, not their other one', async () => {
    const [host, friend] = [await person(), await person()];
    const other = await server.connect(friend.cookie);
    const elsewhere = watch(other);
    await create(other, settings([], false));
    const id = await create(host.client, settings([], false));
    await enter(friend.client, id);
    let closedElsewhere = false;
    other.on('table:closed', () => { closedElsewhere = true; });
    const closed = new Promise((resolve) => friend.client.on('table:closed', resolve));
    const seat = host.table.latest().seats.findIndex((s) => s?.name === friend.name);
    await ask((ack) => host.client.emit('table:remove-seat', { seat }, ack));
    expect(await closed).toContain('removed');
    await ask((ack) => other.emit('table:add-bot', { seat: 4, level: 'easy' }, ack));
    await elsewhere.until((v) => v.seats[4] !== null);
    expect(closedElsewhere).toBe(false);
  });

  it('stores the last results before the server stops', async () => {
    const short = await startServer({ db: server.db });
    const me = await person(short);
    await create(me.client, settings(['easy'], true));
    const view = await me.table.until((v) => v.you.legal !== null || v.hand?.result != null);
    // Leaving counts as folding, so this is a lost hand that has to be stored on the way out.
    if (!view.hand?.result) await ask((ack) => me.client.emit('table:leave', ack));
    await short.stop();
    expect((await server.get('/api/me', me.cookie)).body.account.stats.handsPlayed).toBeGreaterThanOrEqual(1);
  });

  it('keeps the seat and chips through a reconnect and a server restart', async () => {
    const first = await startServer({ db: server.db });
    const host = await person(first);
    const id = await create(host.client, settings(['easy'], false));
    const before = await host.table.until((v) => v.seats.filter(Boolean).length === 2);
    host.client.disconnect();
    await first.stop();

    const second = await startServer({ db: server.db });
    const client = await second.connect(host.cookie);
    const mine = await ask<{ tables: { id: string }[] }>((ack) => client.emit('tables:mine', ack));
    expect(mine.tables.map((t) => t.id)).toContain(id);
    const table = watch(client);
    await enter(client, id);
    const after = await table.until(() => true);
    expect(after.you).toMatchObject({ seat: before.you.seat, isHost: true });
    expect(after.seats.map((s) => s?.stack)).toEqual(before.seats.map((s) => s?.stack));
    await second.stop();
  });

  it('rejects malformed messages without falling over', async () => {
    const me = await person();
    const send = me.client as unknown as { emit: (event: string, ...args: unknown[]) => void };
    const bad = (event: string, input: unknown) => new Promise((resolve) => send.emit(event, input, resolve));
    expect(await bad('table:create', { bots: ['genius'] })).toMatchObject({ ok: false });
    expect(await bad('table:create', null)).toMatchObject({ ok: false });
    expect(await bad('table:enter', null)).toMatchObject({ ok: false });
    expect(await bad('table:act', { turnId: 'x' })).toMatchObject({ ok: false });
    send.emit('table:enter');
    send.emit('table:act', 1, 2, 3);
    expect(await bad('table:enter', { tableId: '../../etc' })).toMatchObject({ ok: false });
  });
});
