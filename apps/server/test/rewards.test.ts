import { advance, applyAction, type HandState, parseCards, startHand } from '@poker/engine';
import type { TableView } from '@poker/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stackedDeck } from '../../../packages/engine/test/helpers.ts';
import { isBluff, rewardFor } from '../src/rewards.ts';
import { Table, type TableSnapshot } from '../src/table.ts';
import { ann, ben, onState, settings, setup } from './table-setup.ts';

/** Two players, or more if there are more hands, put in everything they have before the flop. */
function allIn(holes: string[], board: string, stacks = holes.map(() => 1000)): HandState {
  let hand = startHand({ seats: stacks.map((stack, seat) => ({ seat, stack })), button: 0, smallBlind: 5, bigBlind: 10, deck: stackedDeck(holes, board) });
  while (hand.phase !== 'complete') {
    if (hand.phase === 'dealing') hand = advance(hand);
    else {
      const { stack, bet } = hand.players.find((p) => p.seat === hand.toAct)!;
      hand = applyAction(hand, hand.currentBet < stack + bet ? { type: 'raise', to: stack + bet } : { type: 'call' });
    }
  }
  return hand;
}

/** Who is dealt first depends on the button, so look for the hand instead of counting seats. */
const seatWith = (hand: HandState, hole: string): number => {
  const wanted = parseCards(hole).sort((a, b) => a - b).join();
  return hand.players.find((p) => [...p.hole].sort((a, b) => a - b).join() === wanted)!.seat;
};

describe('what a hand is worth', () => {
  it.each([
    ['Ah Kh', 'Qh Jh Th 2c 3d', ['straightFlush', 'royalFlush']],
    ['9h Kh', 'Qh Jh Th 2c 3d', ['straightFlush']],
    ['Ac Ad', 'Ah As 7d 2c 3d', ['quads']],
    ['Ac Ad', 'Ah 7s 7d 2c 3d', ['fullHouse']],
    ['Ah 4h', 'Qh Jh 8h 2c 3d', ['flush']],
    ['Ac Ad', 'Ah 9s 7d 2c 3d', []],
    // The flush lies on the table, so it is nobody's own.
    ['Ah 4c', 'Qh Jh 8h 2h 3h', []],
  ])('names the hand that %s makes with %s', (hole, board, expected) => {
    const hand = allIn([hole, '5s 6c'], board);
    const { feats } = rewardFor(hand, seatWith(hand, hole), null);
    expect(feats.filter((feat) => !['firstWin', 'hundred', 'knockout'].includes(feat))).toEqual(expected);
  });

  it('gives more gold for a bigger pot and for everyone who is out, and none to those who lost', () => {
    const hand = allIn(['Ac Ad', 'Kc Kd', 'Qc Qd'], '2s 7h 9c 4d 3s');
    const winner = seatWith(hand, 'Ac Ad');
    expect(rewardFor(hand, winner, null)).toMatchObject({ gold: 10 + 2 * 25, feats: ['firstWin', 'hundred', 'knockout'] });
    for (const loser of [0, 1, 2].filter((seat) => seat !== winner)) expect(rewardFor(hand, loser, 5)).toEqual({ gold: 0, feats: [] });

    // Everybody folds to the big blind: a win, but hardly a pot.
    let quick = startHand({ seats: [0, 1, 2].map((seat) => ({ seat, stack: 1000 })), button: 0, smallBlind: 5, bigBlind: 10, deck: stackedDeck(['2c 7d', '3c 8d', '4c 9d'], '') });
    while (quick.phase !== 'complete') quick = applyAction(quick, { type: 'fold' });
    expect(rewardFor(quick, quick.result!.payouts[0]!.seat, null)).toEqual({ gold: 1, feats: ['firstWin', 'hundred'] });
  });

  it('counts a long shot only for whoever wins the most, and only with a chance of at most 20%', () => {
    const hand = allIn(['2c 7d', 'Ac Ad'], '7h 7s 9c 4d 3s');
    const seat = seatWith(hand, '2c 7d');
    expect(rewardFor(hand, seat, 12).feats).toContain('longShot');
    expect(rewardFor(hand, seat, 20).feats).toContain('longShot');
    expect(rewardFor(hand, seat, 21).feats).not.toContain('longShot');
    expect(rewardFor(hand, seat, null).feats).not.toContain('longShot');
    // The short stack takes the main pot, the one with the most chips the side pot, which is bigger.
    const split = allIn(['Ac Ad', 'Kc Kd', 'Qc Qd'], '2s 7h 9c 4d 3s', [1000, 1000, 1000].map((stack, i) => (i === 0 ? 100 : stack)));
    const paid = split.result!.payouts.toSorted((a, b) => b.amount - a.amount);
    if (paid.length > 1) expect(rewardFor(split, paid[1]!.seat, 5).feats).not.toContain('longShot');
  });

  it('knows a bluff from a hand', () => {
    const hole = (cards: string) => parseCards(cards) as [number, number];
    expect(isBluff(hole('2c 7d'), [])).toBe(true);
    expect(isBluff(hole('Ac Ad'), [])).toBe(false);
    expect(isBluff(hole('2c 7d'), parseCards('Ah Kh 9s'))).toBe(true);
    expect(isBluff(hole('2c 9d'), parseCards('Ah Kh 9s'))).toBe(false);
    // The pair is there for everyone.
    expect(isBluff(hole('2c 7d'), parseCards('Ah As 9s'))).toBe(true);
  });
});

describe('at the table', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const person = (stack: number) => ({ id: 'ann', name: 'Ann', kind: 'human', level: null, stack, away: false }) as const;
  const bot = (name: string, stack: number) => ({ id: `bot:${name}`, name, kind: 'bot', level: 'easy', stack, away: false }) as const;

  /** Ann has nearly everything and calls until the game is decided. */
  async function winGame(seats: TableSnapshot['seats'], gone: Record<string, number> = {}) {
    const { hooks, records } = setup();
    const table = new Table({ id: 'aaaaaa', settings, hostId: 'ann', started: true, button: 0, handNumber: 9, seats, gone }, hooks);
    let view = {} as TableView;
    table.enter(ann, onState((next) => { view = next; }));
    for (let second = 0; second < 3000 && view.phase !== 'over'; second++) {
      const { hand, you: { legal } } = view;
      if (legal && hand?.turn) table.playerActs('ann', hand.turn.id, legal.raise ? { type: 'raise', to: legal.raise.max } : { type: legal.canCheck ? 'check' : 'call' });
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(view.phase).toBe('over');
    expect(view.seats[0]!.stack).toBeGreaterThan(0);
    return records;
  }

  it('celebrates the end of a game once, by how many others are out', async () => {
    const small = await winGame([person(5000), bot('Dusty', 0), bot('Colt', 25)]);
    expect(small.at(-1)!.feats).toContain('knockout');
    expect(small.flatMap((r) => r.feats)).not.toContain('lastStanding');

    const medium = await winGame([person(5000), bot('Dusty', 0), bot('Colt', 25)], { 'bot:Sage': 0, 'bot:Hank': 300 });
    expect(medium.filter((r) => r.feats.includes('lastStanding'))).toEqual([medium.at(-1)]);
    expect(medium.at(-1)!.feats).not.toContain('fullTable');

    const full = await winGame([person(9000), bot('Dusty', 0), bot('Sage', 0), bot('Marfa', 0), bot('Tex', 0), bot('Willa', 0), bot('Hank', 0), bot('Colt', 25)]);
    expect(full.at(-1)!.feats).toEqual(expect.arrayContaining(['lastStanding', 'fullTable']));
  });

  it('rewards a bluff that is shown completely, and nothing else', async () => {
    const { hooks, feats } = setup();
    const table = Table.create('aaaaaa', ann, settings, [], hooks);
    const views: Record<string, TableView> = {};
    for (const user of [ann, ben]) table.enter(user, onState((view) => { views[user.id] = view; }));
    table.start('ann');
    const expected: typeof feats = [];
    let bluffs = 0;
    for (let round = 0; round < 14; round++) {
      while (!views.ann!.hand?.turn) await vi.advanceTimersByTimeAsync(500);
      const { hand } = views.ann!;
      const loser = views.ann!.you.seat === hand!.toAct ? 'ann' : 'ben';
      const winner = loser === 'ann' ? 'ben' : 'ann';
      table.playerActs(loser, hand!.turn!.id, { type: 'fold' });
      const cards = views[winner]!.seats[views[winner]!.you.seat!]!.hand!.cards as [number, number];
      table.showCards(winner, hand!.number, [0]);
      expect(feats).toEqual(expected);
      if (round % 3 === 2) { await vi.advanceTimersByTimeAsync(9000); continue; }
      table.showCards(winner, hand!.number, [1]);
      if (isBluff(cards, [])) { expected.push([winner, 'bluff']); bluffs++; }
      expect(feats).toEqual(expected);
      await vi.advanceTimersByTimeAsync(9000);
    }
    expect(bluffs).toBeGreaterThan(1);
  });
});
