import type { Card } from './cards.ts';
import { evaluateMasks, HIGH_BIT, LOW_BIT } from './evaluate.ts';
import { handPercentile } from './ranges.ts';

/** Every pair of hole cards has a number from 0 to 1325. Lists about holdings are indexed by it. */
export const HOLDING_COUNT = 1326;
export const FIRST = new Uint8Array(HOLDING_COUNT);
export const SECOND = new Uint8Array(HOLDING_COUNT);
/** The holding's cards as masks, see `evaluateMasks`. */
export const LOW = new Int32Array(HOLDING_COUNT);
export const HIGH = new Int32Array(HOLDING_COUNT);

for (let a = 0, i = 0; a < 52; a++) {
  for (let b = a + 1; b < 52; b++, i++) {
    FIRST[i] = a;
    SECOND[i] = b;
    LOW[i] = LOW_BIT[a]! | LOW_BIT[b]!;
    HIGH[i] = HIGH_BIT[a]! | HIGH_BIT[b]!;
  }
}

/** Holdings sorted from best to worst, without the ones that are impossible on this board. */
export type Order = Uint16Array;

const byKey = (keys: Float64Array): Order => {
  keys.sort();
  return Uint16Array.from(keys, (key) => key % 2048);
};

export const PREFLOP_ORDER: Order = byKey(
  Float64Array.from({ length: HOLDING_COUNT }, (_, i) => Math.round(handPercentile([FIRST[i]!, SECOND[i]!]) * 1e6) * 2048 + i),
);

const ONE_SUIT = 0x1fff;

/** For each set of ranks: how many single ranks would complete a straight. */
const STRAIGHT_OUTS = Uint8Array.from({ length: 1 << 13 }, (_, ranks) => {
  const straight = (mask: number): boolean => {
    const withLowAce = (mask << 1) | (mask >> 12);
    return (withLowAce & (withLowAce << 1) & (withLowAce << 2) & (withLowAce << 3) & (withLowAce << 4)) !== 0;
  };
  if (straight(ranks)) return 0;
  let outs = 0;
  for (let rank = 0; rank < 13; rank++) if (straight(ranks | (1 << rank))) outs++;
  return outs;
});

function bitCount(mask: number): number {
  let count = 0;
  for (; mask; mask &= mask - 1) count++;
  return count;
}

const ranksOf = (low: number, high: number): number => (low & ONE_SUIT) | (low >> 13) | (high & ONE_SUIT) | (high >> 13);

/**
 * Sorts all holdings by how good they look on this board. Before the river, draws move up by
 * their chance to get there, because that is how people play them.
 */
export function rankHoldings(board: readonly Card[]): Order {
  let boardLow = 0;
  let boardHigh = 0;
  for (const card of board) {
    boardLow |= LOW_BIT[card]!;
    boardHigh |= HIGH_BIT[card]!;
  }

  const keys = new Float64Array(HOLDING_COUNT);
  let count = 0;
  for (let i = 0; i < HOLDING_COUNT; i++) {
    if (LOW[i]! & boardLow || HIGH[i]! & boardHigh) continue;
    keys[count++] = (0x1000000 - evaluateMasks(LOW[i]! | boardLow, HIGH[i]! | boardHigh)) * 2048 + i;
  }
  const made = byKey(keys.subarray(0, count));
  const cardsToCome = 5 - board.length;
  if (cardsToCome === 0) return made;

  const boardSuits = [boardLow & ONE_SUIT, boardLow >> 13, boardHigh & ONE_SUIT, boardHigh >> 13].map(bitCount);
  const flushSuit = boardSuits.findIndex((n) => n === 2 || n === 3);
  const boardStraightOuts = STRAIGHT_OUTS[ranksOf(boardLow, boardHigh)]!;
  const withDraws = new Float64Array(count);
  for (let place = 0; place < count; place++) {
    const i = made[place]!;
    const suited = Number((FIRST[i]! & 3) === flushSuit) + Number((SECOND[i]! & 3) === flushSuit);
    const flushDraw = flushSuit >= 0 && suited > 0 && boardSuits[flushSuit]! + suited === 4;
    const straightOuts = Math.max(0, STRAIGHT_OUTS[ranksOf(LOW[i]! | boardLow, HIGH[i]! | boardHigh)]! - boardStraightOuts);
    const outs = (flushDraw ? 9 : 0) + straightOuts * (flushDraw ? 3 : 4);
    const chance = 1 - (1 - outs / 47) ** cardsToCome;
    const behind = place / count;
    withDraws[place] = Math.round((behind - Math.max(0, behind - 0.06) * chance) * 1e6) * 2048 + i;
  }
  return byKey(withDraws);
}

/** Weight 1 for every holding that can exist next to these cards, 0 for the others. */
export function possibleHoldings(known: readonly Card[]): Float64Array {
  let low = 0;
  let high = 0;
  for (const card of known) {
    low |= LOW_BIT[card]!;
    high |= HIGH_BIT[card]!;
  }
  return Float64Array.from({ length: HOLDING_COUNT }, (_, i) => (LOW[i]! & low || HIGH[i]! & high ? 0 : 1));
}
