import type { Card, Hole } from './cards.ts';
import { categoryOf, evaluate, evaluateMasks, HIGH_BIT, LOW_BIT } from './evaluate.ts';
import type { Random } from './random.ts';
import { handPercentile } from './ranges.ts';

/** What we assume about an opponent's hidden cards, based only on how they have bet. */
export interface OpponentRange {
  /** Share of starting hands they would play this way. 1 means any two cards. */
  preflop: number;
  /** Chance they would keep betting like this without at least a pair of their own. 1 means no read. */
  airFrequency: number;
}

export const ANY_TWO: OpponentRange = { preflop: 1, airFrequency: 1 };

interface Combo {
  a: Card;
  b: Card;
  /** Chance of keeping this combo when it is drawn. */
  weight: number;
}

/** Every two-card hand an opponent could hold, given the cards we can see and how they bet. */
function buildCombos(live: readonly Card[], board: readonly Card[], range: OpponentRange): Combo[] {
  const reads = range.airFrequency < 1 && board.length >= 3;
  const boardOnly = reads ? boardCategory(board) : 0;
  const combos: Combo[] = [];
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i]!;
      const b = live[j]!;
      if (range.preflop < 1 && handPercentile([a, b]) > range.preflop) continue;
      const madeHand = !reads || categoryOf(evaluate([a, b, ...board])) > boardOnly;
      combos.push({ a, b, weight: madeHand ? 1 : range.airFrequency });
    }
  }
  return combos;
}

/** What the board makes on its own, so a paired board does not count as a player's pair. */
function boardCategory(board: readonly Card[]): number {
  const ranks = new Map<number, number>();
  for (const card of board) ranks.set(card >> 2, (ranks.get(card >> 2) ?? 0) + 1);
  const counts = [...ranks.values()].sort((a, b) => b - a);
  if ((counts[0] ?? 0) >= 3) return 3;
  if (counts[0] === 2) return counts[1] === 2 ? 2 : 1;
  return 0;
}

const MAX_REDRAWS = 40;

/**
 * Estimates how often a hand wins by dealing out the unknown cards many times.
 * Ties count as a share of a win.
 */
export function estimateEquity(
  hole: Hole,
  board: readonly Card[],
  opponents: readonly OpponentRange[],
  iterations: number,
  random: Random,
): number {
  const known = new Set<Card>([...hole, ...board]);
  const live: Card[] = [];
  for (let card = 0; card < 52; card++) if (!known.has(card)) live.push(card);

  // Opponents who bet the same way share one list.
  const lists = new Map<string, Combo[]>();
  const combos = opponents.map((range) => {
    if (range.preflop >= 1 && range.airFrequency >= 1) return null;
    const key = `${range.preflop} ${range.airFrequency}`;
    const list = lists.get(key) ?? buildCombos(live, board, range);
    lists.set(key, list);
    return list;
  });

  // usedIn[card] holds the last deal in which the card was drawn, so nothing has to be cleared.
  const usedIn = new Int32Array(52);
  const draw = (deal: number): Card => {
    for (;;) {
      const card = live[Math.floor(random() * live.length)]!;
      if (usedIn[card] !== deal) {
        usedIn[card] = deal;
        return card;
      }
    }
  };

  const missing = 5 - board.length;
  let shownLow = 0;
  let shownHigh = 0;
  for (const card of board) {
    shownLow |= LOW_BIT[card]!;
    shownHigh |= HIGH_BIT[card]!;
  }
  const hands = opponents.map((): [Card, Card] => [0, 0]);

  let won = 0;
  for (let deal = 1; deal <= iterations; deal++) {
    for (let i = 0; i < hands.length; i++) {
      const hand = hands[i]!;
      const choices = combos[i];
      let found = false;
      if (choices?.length) {
        for (let tries = 0; tries < MAX_REDRAWS && !found; tries++) {
          const combo = choices[Math.floor(random() * choices.length)]!;
          if (usedIn[combo.a] === deal || usedIn[combo.b] === deal) continue;
          if (combo.weight < 1 && random() > combo.weight) continue;
          usedIn[combo.a] = deal;
          usedIn[combo.b] = deal;
          hand[0] = combo.a;
          hand[1] = combo.b;
          found = true;
        }
      }
      if (!found) {
        hand[0] = draw(deal);
        hand[1] = draw(deal);
      }
    }
    let low = shownLow;
    let high = shownHigh;
    for (let i = 0; i < missing; i++) {
      const card = draw(deal);
      low |= LOW_BIT[card]!;
      high |= HIGH_BIT[card]!;
    }

    const score = ([a, b]: Hole): number => evaluateMasks(low | LOW_BIT[a]! | LOW_BIT[b]!, high | HIGH_BIT[a]! | HIGH_BIT[b]!);
    const target = score(hole);
    let ties = 1;
    let lost = false;
    for (const hand of hands) {
      const value = score(hand);
      if (value > target) {
        lost = true;
        break;
      }
      if (value === target) ties++;
    }
    if (!lost) won += 1 / ties;
  }
  return won / iterations;
}
