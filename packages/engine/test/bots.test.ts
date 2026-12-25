import { describe, expect, it } from 'vitest';
import {
  type Action, advance, applyAction, BOT_LEVELS, type BotLevel, botView, cloneHand, createDeck, decide, type HandState,
  legalActions, shuffle, startHand, type Tendencies, TYPICAL,
} from '../src/index.ts';
import { call, check, raise, seeded, stackedDeck } from './helpers.ts';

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

/**
 * Lets a bot decide 40 times after these moves, and counts what it does.
 * The last player is on the button. With two players that one acts first before the flop.
 */
function choices(level: BotLevel, holes: string[], board: string, moves: Action[], tendencies = TYPICAL): Record<Action['type'], number> {
  let hand = startHand({
    seats: holes.map((_, seat) => ({ seat, stack: 2000 })), button: holes.length - 1, smallBlind: 10, bigBlind: 20, deck: stackedDeck(holes, board),
  });
  for (const move of moves) {
    hand = applyAction(hand, move);
    while (hand.phase === 'dealing') hand = advance(hand);
  }
  const count = { fold: 0, check: 0, call: 0, raise: 0 };
  for (let seed = 0; seed < 40; seed++) count[decide(botView(hand, () => tendencies), level, seeded(seed)).type]++;
  return count;
}

/** Two players who checked all the way, so the first one starts the betting on the river. */
const TO_THE_RIVER = [call, check, check, check, check, check];

describe('bots', () => {
  it('play along instead of folding most hands', () => {
    // The first four bots of a mixed table, which is what a new table starts with.
    expect(againstRaises(['medium', 'easy', 'hard', 'medium'], 300, 31).folded).toBeLessThan(0.45);
    for (const level of BOT_LEVELS) {
      expect(againstRaises([level], 300, 32).gaveUp, `${level} bot folding to a raise`).toBeLessThan(0.3);
    }
    // Over a thousand hands take a few seconds, and longer on a busy computer.
  }, 20_000);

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

  it.each(BOT_LEVELS)('%s never folds the best possible hand', (level) => {
    const { call: calls, raise: raises } = choices(level, ['2c 7d', 'As Ks'], 'Qs Js Ts 2d 3c', [...TO_THE_RIVER, raise(400)]);
    expect(calls + raises).toBe(40);
  });

  it.each([['easy', 28], ['medium', 36], ['hard', 40]] as const)('%s stays out of a raising war with a weak hand', (level, times) => {
    const { fold } = choices(level, ['Ac Ad', 'Kd 8s', 'Qc Qd', 'Ah Kh'], '', [raise(60), raise(180), raise(480)]);
    expect(fold).toBeGreaterThanOrEqual(times);
  });

  it('hard adjusts to how someone plays, easy does not notice', () => {
    const facingBet = (level: BotLevel, who: Partial<Tendencies>) =>
      choices(level, ['2c 7d', '9h 8h'], 'Ks 9s 5d 3c Qd', [...TO_THE_RIVER, raise(40)], { ...TYPICAL, ...who });
    const withNothing = (level: BotLevel, who: Partial<Tendencies>) =>
      choices(level, ['2c 7d', '6h 4h'], 'Ks 9s 5d Jc Qd', [...TO_THE_RIVER, check], { ...TYPICAL, ...who });
    const bluffer = { bet: 0.9 };
    const careful = { bet: 0.1 };

    expect(facingBet('hard', bluffer).fold).toBeLessThan(facingBet('hard', careful).fold);
    expect(withNothing('hard', { fold: 1.8 }).raise).toBeGreaterThan(withNothing('hard', { fold: 0 }).raise + 20);
    expect(facingBet('easy', bluffer)).toEqual(facingBet('easy', careful));
  });
});
