import type { Card, Hole } from './cards.ts';
import { evaluateMasks, HIGH_BIT, LOW_BIT } from './evaluate.ts';
import type { Random } from './random.ts';

/** With this many random boards, the numbers are off by less than half a percent. */
const BOARDS = 20_000;

/**
 * How often each of these hands is the best one, from 0 to 1, over all the ways the board can still turn out.
 * Shared pots count in part. It only knows the cards it is given: anything else, such as what others have
 * folded, counts as still in the deck, so the numbers tell nobody more than they can see for themselves.
 */
export function winChances(hands: readonly Hole[], board: readonly Card[], random: Random): number[] {
  const seen = new Set<Card>([...hands.flat(), ...board]);
  const rest = Array.from({ length: 52 }, (_, card) => card).filter((card) => !seen.has(card));
  const lows = hands.map(([a, b]) => LOW_BIT[a]! | LOW_BIT[b]!);
  const highs = hands.map(([a, b]) => HIGH_BIT[a]! | HIGH_BIT[b]!);
  const won = hands.map(() => 0);
  const scores = hands.map(() => 0);
  let boards = 0;

  const count = (low: number, high: number): void => {
    boards++;
    let best = 0;
    let sharing = 0;
    for (let i = 0; i < hands.length; i++) {
      const score = (scores[i] = evaluateMasks(low | lows[i]!, high | highs[i]!));
      if (score > best) [best, sharing] = [score, 1];
      else if (score === best) sharing++;
    }
    for (let i = 0; i < hands.length; i++) if (scores[i] === best) won[i]! += 1 / sharing;
  };
  /** Goes through every way to add `missing` cards, starting with the card at `from`. */
  const complete = (low: number, high: number, missing: number, from: number): void => {
    if (missing === 0) { count(low, high); return; }
    for (let i = from; i <= rest.length - missing; i++) complete(low | LOW_BIT[rest[i]!]!, high | HIGH_BIT[rest[i]!]!, missing - 1, i + 1);
  };

  const low = board.reduce((mask, card) => mask | LOW_BIT[card]!, 0);
  const high = board.reduce((mask, card) => mask | HIGH_BIT[card]!, 0);
  const missing = 5 - board.length;
  if (missing <= 2) complete(low, high, missing, 0);
  else {
    // Before the flop there are over a million boards. The server has better things to do.
    for (let n = 0; n < BOARDS; n++) {
      let [l, h] = [low, high];
      for (let i = 0; i < missing; i++) {
        const at = i + Math.floor(random() * (rest.length - i));
        [rest[i], rest[at]] = [rest[at]!, rest[i]!];
        l |= LOW_BIT[rest[i]!]!;
        h |= HIGH_BIT[rest[i]!]!;
      }
      count(l, h);
    }
  }
  return won.map((times) => times / boards);
}
