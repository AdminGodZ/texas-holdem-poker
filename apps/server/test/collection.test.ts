import { type Account, BOTS, type Earned, FEATS, has, itemsOf, KINDS, lookOf, prizeOf, START_GOLD, wayTo } from '@poker/protocol';
import { problems } from '@poker/protocol/messages';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Accounts, type HandRecord } from '../src/accounts.ts';
import { ask, startServer, watch } from './helpers.ts';

let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => { server = await startServer(); });
afterAll(() => server.stop());

const me = async (cookie: string): Promise<Account> => (await server.get('/api/me', cookie)).body.account;
const pick = (how: 'buy' | 'wear', kind: string, item: string, cookie?: string) => server.post(`/api/collection/${how}`, { kind, item }, cookie);

/** Hands won in the name of someone, as the table would report them. */
async function win(username: string, hands: Partial<HandRecord>[]): Promise<Earned[]> {
  const accounts = new Accounts(server.db);
  const user = (await server.db.convex.run((ctx) => ctx.db.query('users').collect())).find((u) => u.username === username)!;
  const news: Earned[] = [];
  for (const hand of hands) {
    const earned = await accounts.recordHands([{ userId: user._id, won: true, net: 10, payout: 20, gold: 0, feats: [], ...hand }]);
    news.push(...earned.values());
  }
  return news;
}

describe('the collection', () => {
  it('starts everyone with some gold and the same face every time', async () => {
    const cookie = await server.register('starter');
    const account = await me(cookie);
    expect(account).toMatchObject({ gold: START_GOLD, owned: [], feats: [], look: { back: 'scene', cloth: 'scene' } });
    expect(has(account, 'mask', account.look.mask)).toBe(true);
    expect((await me(cookie)).look).toEqual(account.look);
  });

  it('sells something once, takes the gold for it and puts it on', async () => {
    const cookie = await server.register('buyer');
    const [first, second] = await Promise.all([pick('buy', 'mask', 'bone', cookie), pick('buy', 'mask', 'bone', cookie)]);
    expect([first.status, second.status]).toEqual([200, 200]);
    const account = await me(cookie);
    expect(account).toMatchObject({ gold: START_GOLD - 100, owned: ['mask:bone'], look: { mask: 'bone' } });
    expect((await pick('wear', 'mask', 'wolf', cookie)).body.account.look.mask).toBe('wolf');
    expect((await pick('wear', 'mask', 'bone', cookie)).body.account.look.mask).toBe('bone');
  });

  it('never lets anyone spend the same gold twice', async () => {
    const cookie = await server.register('spender');
    const replies = await Promise.all([pick('buy', 'mask', 'bone', cookie), pick('buy', 'mask', 'scorpion', cookie), pick('buy', 'back', 'frost', cookie)]);
    expect(replies.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    const account = await me(cookie);
    expect(account.gold).toBe(0);
    expect(account.owned).toHaveLength(1);
  });

  it('refuses what costs too much, what has to be earned and what does not exist', async () => {
    const cookie = await server.register('dreamer');
    expect(await pick('buy', 'cloth', 'royal', cookie)).toMatchObject({ status: 409, body: { error: problems.poor } });
    expect(await pick('buy', 'mask', 'sun', cookie)).toMatchObject({ status: 409, body: { error: problems.notForSale } });
    expect(await pick('buy', 'mask', 'wolf', cookie)).toMatchObject({ status: 409, body: { error: problems.notForSale } });
    for (const item of ['sun', 'bone']) expect(await pick('wear', 'mask', item, cookie)).toMatchObject({ status: 409, body: { error: problems.notYours } });
    for (const [kind, item] of [['mask', 'toString'], ['mask', 'nobody'], ['hat', 'wolf'], ['cloth', 'wolf']]) expect((await pick('wear', kind!, item!, cookie)).status).toBe(400);
    expect((await server.post('/api/collection/buy', { kind: 'mask', item: 'bone', price: 0 }, cookie)).status).toBe(200);
    expect((await me(cookie)).gold).toBe(START_GOLD - 100);
    expect((await pick('buy', 'mask', 'scorpion')).status).toBe(401);
  });

  it('pays for a feat only the first time, and hands over what comes with it', async () => {
    const cookie = await server.register('winner');
    expect((await pick('wear', 'mask', 'spade', cookie)).status).toBe(409);
    const news = await win('winner', [{ gold: 4, feats: ['firstWin', 'flush'] }, { gold: 3, feats: ['firstWin', 'flush'] }]);
    const first = 4 + FEATS.firstWin + FEATS.flush;
    expect(news).toEqual([
      { gold: first, total: START_GOLD + first, feats: ['firstWin', 'flush'] },
      { gold: 3, total: START_GOLD + first + 3, feats: [] },
    ]);
    expect(await me(cookie)).toMatchObject({ gold: START_GOLD + first + 3, feats: ['firstWin', 'flush'], stats: { handsWon: 2, handsPlayed: 2 } });
    expect((await pick('wear', 'mask', 'spade', cookie)).body.account.look.mask).toBe('spade');
  });

  it('celebrates the hundredth win, not the ones before', async () => {
    const cookie = await server.register('regular');
    const news = await win('regular', Array.from({ length: 101 }, () => ({ feats: ['hundred' as const] })));
    expect(news).toEqual([{ gold: FEATS.hundred, total: START_GOLD + FEATS.hundred, feats: ['hundred'] }]);
    expect((await me(cookie)).stats.handsWon).toBe(101);
  });

  it('still takes hands from a server that knows nothing about gold', async () => {
    const cookie = await server.register('veteran');
    const user = (await server.db.convex.run((ctx) => ctx.db.query('users').collect())).find((u) => u.username === 'veteran')!;
    const { api } = await import('../convex/_generated/api.js');
    await server.db.mutation(api.accounts.recordHands, { records: [{ userId: user._id, won: true, net: 5, payout: 10 }] });
    expect(await me(cookie)).toMatchObject({ gold: START_GOLD, feats: [], stats: { handsWon: 1, netChips: 5 } });
  });
});

describe('looks at the table', () => {
  it('shows a new face, card back and cloth to everyone at once, and after a restart', async () => {
    const [hostCookie, guestCookie] = [await server.register('hostess'), await server.register('visitor')];
    await win('hostess', [{ gold: 5000 }]);
    const [host, guest] = [await server.connect(hostCookie), await server.connect(guestCookie)];
    const { tableId } = await ask<{ tableId: string }>((ack) => host.emit('table:create', { bots: ['easy', 'hard'], names: ['Marfa', 'Tex'], startingChips: 1000, smallBlind: 5, turnSeconds: 30, rising: false, startNow: false }, ack));
    const [seenByHost, seenByGuest] = [watch(host), watch(guest)];
    await ask((ack) => host.emit('table:enter', { tableId }, ack));
    await ask((ack) => guest.emit('table:enter', { tableId }, ack));
    const start = await seenByGuest.until((view) => view.seats.filter(Boolean).length === 4);
    expect(start.cloth).toBe('scene');
    const bots = start.seats.filter((seat) => seat?.kind === 'bot');
    expect(bots.map((seat) => [seat!.name, seat!.level, seat!.mask]).sort()).toEqual([['Marfa', 'easy', BOTS.Marfa.mask], ['Tex', 'hard', BOTS.Tex.mask]]);

    await pick('buy', 'mask', 'fire', hostCookie);
    await pick('buy', 'back', 'phoenix', hostCookie);
    await pick('buy', 'cloth', 'storm', hostCookie);
    const dressed = await seenByGuest.until((view) => view.cloth === 'storm');
    expect(dressed.seats.find((seat) => seat?.name === 'hostess')).toMatchObject({ mask: 'fire', back: 'phoenix' });
    // Only the host decides what lies on the table.
    await win('visitor', [{ gold: 5000 }]);
    await pick('buy', 'cloth', 'roses', guestCookie);
    await pick('wear', 'mask', 'oni', guestCookie);
    await seenByHost.until((view) => view.seats.some((seat) => seat?.name === 'visitor' && seat.mask === 'oni'));
    expect(seenByHost.latest().cloth).toBe('storm');

    // Leaving and coming back over the same connection keeps the new look.
    await ask((ack) => guest.emit('table:leave', ack));
    await ask((ack) => guest.emit('table:enter', { tableId }, ack));
    expect((await seenByGuest.until((view) => view.seats.some((seat) => seat?.name === 'visitor'))).seats.find((seat) => seat?.name === 'visitor')!.mask).toBe('oni');
    await ask((ack) => host.emit('table:leave', ack));
    expect((await seenByGuest.until((view) => view.cloth !== 'storm')).cloth).toBe('roses');
  });

  it('tells only the winner what the hand was worth', async () => {
    const [a, b] = [await server.register('gold_a'), await server.register('gold_b')];
    const [first, second] = [await server.connect(a), await server.connect(b)];
    const { tableId } = await ask<{ tableId: string }>((ack) => first.emit('table:create', { bots: [], startingChips: 1000, smallBlind: 5, turnSeconds: 30, rising: false, startNow: false }, ack));
    const heard: [who: string, earned: Earned][] = [];
    first.on('earned', (earned) => heard.push(['gold_a', earned]));
    second.on('earned', (earned) => heard.push(['gold_b', earned]));
    const views = [watch(first), watch(second)];
    await ask((ack) => first.emit('table:enter', { tableId }, ack));
    await ask((ack) => second.emit('table:enter', { tableId }, ack));
    await ask((ack) => first.emit('table:start', ack));
    const turn = await views[0]!.until((view) => Boolean(view.hand?.turn));
    const loser = turn.you.seat === turn.hand!.toAct ? 0 : 1;
    await ask((ack) => [first, second][loser]!.emit('table:act', { turnId: turn.hand!.turn!.id, action: { type: 'fold' } }, ack));
    await expect.poll(() => heard.length).toBeGreaterThan(0);
    const winner = loser === 0 ? 'gold_b' : 'gold_a';
    expect(heard[0]).toEqual([winner, { gold: 1 + FEATS.firstWin, total: START_GOLD + 1 + FEATS.firstWin, feats: ['firstWin'] }]);
    expect(heard.every(([who]) => who === winner)).toBe(true);
  });
});

describe('the list of things', () => {
  it('has a way to everything, and every feat gives gold', () => {
    for (const kind of KINDS) {
      const ways = itemsOf(kind).map((item) => wayTo(kind, item)!);
      expect(ways).toContain('free');
      for (const way of ways) expect(way === 'free' || (typeof way === 'number' ? way >= START_GOLD : FEATS[way] > 0)).toBe(true);
    }
    expect(prizeOf('flush')).toEqual({ kind: 'mask', item: 'spade' });
    expect(prizeOf('firstWin')).toBeNull();
    // Every bot has a face of its own, and it is none of those that new players start with.
    const faces = Object.values(BOTS).map((bot) => bot.mask);
    expect(new Set(faces).size).toBe(faces.length);
    for (const face of faces) expect(wayTo('mask', face)).not.toBe('free');
  });

  it('falls back to something known if a stored thing is gone', () => {
    expect(lookOf('someone', { mask: 'retired', back: 'toString', cloth: 'royal' })).toEqual({ ...lookOf('someone'), cloth: 'royal' });
  });
});
