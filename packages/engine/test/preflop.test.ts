import { describe, expect, it } from 'vitest';
import {
  type Action, applyAction, BOT_LEVELS, type BotLevel, botView, createDeck, decide, handPercentile, seededRandom, shuffle, startHand,
  TEMPERS, TYPICAL,
} from '../src/index.ts';
import { call, raise, seeded, stackedDeck } from './helpers.ts';

/** Five bots with every kind of temper and 100 big blinds each. Collects what they do before the flop. */
function preflopOf(level: BotLevel, hands: number) {
  const random = seededRandom(17);
  let allIns = 0;
  let facedRaise = 0;
  let raisedBack = 0;
  const first: number[] = [];
  const weakest: number[] = [];
  for (let n = 0; n < hands; n++) {
    let hand = startHand({
      seats: [0, 1, 2, 3, 4].map((seat) => ({ seat, stack: 1000 })), button: n % 5, smallBlind: 5, bigBlind: 10,
      deck: shuffle(createDeck(), (max) => Math.floor(random() * max)),
    });
    let allIn = false;
    while (hand.phase === 'betting' && hand.street === 'preflop') {
      const view = botView(hand);
      const action = decide(view, level, random, TEMPERS[(hand.toAct! + n) % TEMPERS.length]);
      if (view.raises === 1) facedRaise++;
      if (action.type === 'raise') {
        if (view.raises === 0) first.push(action.to / 10);
        if (view.raises === 1) raisedBack++;
        if (action.to === view.legal.raise!.max) {
          allIn = true;
          weakest.push(handPercentile(view.hole));
        }
      }
      hand = applyAction(hand, action);
    }
    allIns += Number(allIn);
  }
  return { allIns: allIns / hands, raisedBack: raisedBack / facedRaise, first, weakest };
}

/** Lets a bot with 100 big blinds decide after these moves, 20 times with each temper. With three players the last one acts first. */
function answers(level: BotLevel, holes: string[], moves: Action[]): Record<Action['type'], number> {
  let hand = startHand({
    seats: holes.map((_, seat) => ({ seat, stack: 2000 })), button: holes.length - 1, smallBlind: 10, bigBlind: 20, deck: stackedDeck(holes),
  });
  for (const move of moves) hand = applyAction(hand, move);
  const count = { fold: 0, check: 0, call: 0, raise: 0 };
  for (let seed = 0; seed < 60; seed++) count[decide(botView(hand, () => TYPICAL), level, seeded(seed), TEMPERS[seed % 3]).type]++;
  return count;
}

describe.each(BOT_LEVELS)('%s bots before the flop', (level) => {
  it('hardly ever go all in with many chips, and raise by normal amounts', () => {
    const { allIns, raisedBack, first, weakest } = preflopOf(level, 1500);
    expect(allIns).toBeLessThan(0.01);
    expect(raisedBack).toBeGreaterThan(0.01);
    expect(raisedBack).toBeLessThan(0.12);
    expect(first.length).toBeGreaterThan(300);
    expect(Math.max(...first)).toBeLessThanOrEqual(7);
    // Only with one of the best hands there are.
    expect(Math.max(0, ...weakest)).toBeLessThan(0.08);
  });

  it('let go of an average hand when someone goes all in', () => {
    expect(answers(level, ['Kd 9s', '7c 2d', 'Ac Qh'], [raise(2000)]).fold).toBe(60);
    expect(answers(level, ['Js Ts', '7c 2d', 'Ac Qh'], [raise(2000)]).fold).toBe(60);
  });

  it('never fold aces, no matter how often someone raises', () => {
    for (const moves of [[raise(60)], [raise(2000)]]) expect(answers(level, ['As Ad', '7c 2d', 'Kc Kh'], moves).fold).toBe(0);
    // The button raises, the small blind raises back, the big blind calls, and the button raises again.
    expect(answers(level, ['As Ad', '7c 2d', 'Kc Kh'], [raise(60), raise(180), call, raise(500)]).fold).toBe(0);
  });
});
