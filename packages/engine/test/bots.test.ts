import { describe, expect, it } from 'vitest';
import {
  advance, ANY_TWO, applyAction, type BotLevel, botView, cloneHand, createDeck, decide, estimateEquity, type HandState,
  handPercentile, type Hole, legalActions, parseCards, shuffle, startHand,
} from '../src/index.ts';
import { seeded } from './helpers.ts';

const hole = (text: string) => parseCards(text) as unknown as Hole;

describe('estimateEquity', () => {
  it.each([
    ['As Ah', '', 1, 0.852],
    ['7c 2d', '', 1, 0.346],
    ['Ks Qs', '', 1, 0.634],
    ['As Ah', '', 5, 0.492],
  ])('gets close to the known odds for %s', (cards, board, opponents, expected) => {
    const equity = estimateEquity(hole(cards), parseCards(board), Array(opponents).fill(ANY_TWO), 40_000, seeded(3));
    expect(equity).toBeCloseTo(expected, 1.7);
  });

  it('is certain on the river with the best possible hand', () => {
    expect(estimateEquity(hole('As Ks'), parseCards('Qs Js Ts 2d 3c'), [ANY_TWO], 500, seeded(1))).toBe(1);
  });

  it('is worth less against a tight range', () => {
    const tight = { preflop: 0.05, airFrequency: 1 };
    const loose = estimateEquity(hole('Ac Jd'), [], [ANY_TWO], 10_000, seeded(5));
    expect(estimateEquity(hole('Ac Jd'), [], [tight], 10_000, seeded(5))).toBeLessThan(loose - 0.15);
  });
});

describe('handPercentile', () => {
  it('puts strong hands first', () => {
    expect(handPercentile(hole('As Ah'))).toBeLessThan(0.01);
    expect(handPercentile(hole('Ks As'))).toBeLessThan(0.05);
    expect(handPercentile(hole('7c 2d'))).toBeGreaterThan(0.9);
    expect(handPercentile(hole('9c 8c'))).toBeLessThan(handPercentile(hole('9c 8d')));
  });
});

/** Plays hands with everyone starting at 100 big blinds, and returns the big blinds won per 100 hands. */
function winRates(levels: BotLevel[], hands: number, seed: number): number[] {
  const random = seeded(seed);
  const int = (max: number) => Math.floor(random() * max);
  const won = levels.map(() => 0);
  for (let n = 0; n < hands; n++) {
    let hand: HandState = startHand({
      seats: levels.map((_, seat) => ({ seat, stack: 2000 })),
      button: n % levels.length,
      smallBlind: 10,
      bigBlind: 20,
      deck: shuffle(createDeck(), int),
    });
    while (hand.phase !== 'complete') {
      hand = hand.phase === 'dealing'
        ? advance(hand)
        : applyAction(hand, decide(botView(hand), levels[hand.toAct!]!, random));
    }
    hand.players.forEach((p, seat) => { won[seat]! += p.stack - 2000; });
  }
  expect(won.reduce((a, b) => a + b, 0)).toBe(0);
  return won.map((chips) => chips / 20 / (hands / 100));
}

/** Someone opens every hand with a normal raise and then checks or calls. Counts what the bots do about it. */
function againstRaises(levels: BotLevel[], hands: number, seed: number): { folded: number; gaveUp: number } {
  const random = seeded(seed);
  const int = (max: number) => Math.floor(random() * max);
  let folds = 0;
  let decisions = 0;
  let raised = 0;
  let gaveUp = 0;
  for (let n = 0; n < hands; n++) {
    let opened = false;
    let hand: HandState = startHand({
      seats: [0, ...levels.map((_, i) => i + 1)].map((seat) => ({ seat, stack: 1000 })),
      button: n % (levels.length + 1), smallBlind: 5, bigBlind: 10, deck: shuffle(createDeck(), int),
    });
    while (hand.phase !== 'complete') {
      if (hand.phase === 'dealing') {
        hand = advance(hand);
        continue;
      }
      const view = botView(hand);
      if (hand.toAct === 0) {
        const opens = hand.street === 'preflop' && hand.raises === 0 && view.legal.raise !== null;
        opened ||= opens;
        hand = applyAction(hand, opens ? { type: 'raise', to: 30 } : { type: view.legal.canCheck ? 'check' : 'call' });
        continue;
      }
      const action = decide(view, levels[hand.toAct! - 1]!, random);
      if (hand.street === 'preflop') {
        decisions++;
        if (action.type === 'fold') folds++;
      }
      hand = applyAction(hand, action);
    }
    if (opened) raised++;
    if (opened && hand.board.length === 0) gaveUp++;
  }
  return { folded: folds / decisions, gaveUp: gaveUp / raised };
}

describe('bots', () => {
  it('play along instead of folding most hands', () => {
    // The first four bots of a mixed table, which is what a new table starts with.
    expect(againstRaises(['medium', 'easy', 'hard', 'medium'], 800, 31).folded).toBeLessThan(0.45);
    for (const level of ['easy', 'medium', 'hard'] as const) {
      expect(againstRaises([level], 800, 32).gaveUp, `${level} bot folding to a raise`).toBeLessThan(0.3);
    }
  });

  it('cannot be influenced by cards they should not see', () => {
    const random = seeded(11);
    const int = (max: number) => Math.floor(random() * max);
    for (let n = 0; n < 40; n++) {
      let hand = startHand({
        seats: [0, 1, 2].map((seat) => ({ seat, stack: 1000 })),
        button: 0, smallBlind: 10, bigBlind: 20, deck: shuffle(createDeck(), int),
      });
      for (let i = 0; i < 6 && hand.phase !== 'complete'; i++) {
        if (hand.phase === 'dealing') {
          hand = advance(hand);
          continue;
        }
        const swapped = cloneHand(hand);
        const hidden = shuffle([...swapped.deck, ...swapped.players.filter((p) => p.seat !== hand.toAct).flatMap((p) => p.hole)], int);
        for (const player of swapped.players) {
          if (player.seat !== hand.toAct) player.hole = [hidden.pop()!, hidden.pop()!];
        }
        swapped.deck = hidden;
        const action = decide(botView(hand), 'hard', seeded(n));
        expect(decide(botView(swapped), 'hard', seeded(n))).toEqual(action);
        expect(legalActions(hand)).not.toBeNull();
        hand = applyAction(hand, action);
      }
    }
  });

  it('gets stronger with each level', () => {
    const [mediumA, easyA] = winRates(['medium', 'easy'], 3000, 21) as [number, number];
    expect(mediumA).toBeGreaterThan(easyA);
    const [hard, medium] = winRates(['hard', 'medium'], 3000, 22) as [number, number];
    expect(hard).toBeGreaterThan(medium);
  }, 60_000);

  it('keeps that order at a full table', () => {
    const rates = winRates(['easy', 'medium', 'hard', 'easy', 'medium', 'hard'], 3000, 23);
    const level = (at: number) => (rates[at]!) + (rates[at + 3]!);
    expect(level(1)).toBeGreaterThan(level(0));
    expect(level(2)).toBeGreaterThan(level(1));
  }, 60_000);
});
