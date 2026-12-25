import { type Card, type Hole, rankName, rankPlural, rankOf } from './cards.ts';

export const Category = {
  highCard: 0,
  pair: 1,
  twoPair: 2,
  threeOfAKind: 3,
  straight: 4,
  flush: 5,
  fullHouse: 6,
  fourOfAKind: 7,
  straightFlush: 8,
} as const;

const WHEEL = 0b1000000001111; // A-2-3-4-5
const FIVE_HIGH = 3;
const ACE = 12;

const topBit = (mask: number): number => 31 - Math.clz32(mask);

/** Highest rank of a straight contained in the rank mask, or -1. */
function straightHigh(mask: number): number {
  const runs = mask & (mask << 1) & (mask << 2) & (mask << 3) & (mask << 4);
  if (runs) return topBit(runs);
  return (mask & WHEEL) === WHEEL ? FIVE_HIGH : -1;
}

/** Packs the `count` highest ranks of the mask into 4-bit slots, padded to `slots` slots. */
function packTop(mask: number, count: number, slots: number): number {
  let packed = 0;
  for (let i = 0; i < slots; i++) {
    packed <<= 4;
    if (i < count && mask) {
      const rank = topBit(mask);
      packed |= rank;
      mask &= ~(1 << rank);
    }
  }
  return packed;
}

const score = (category: number, detail: number): number => (category << 20) | detail;

/**
 * A set of cards as two bit masks with 13 bits per suit: clubs and diamonds in `low`, hearts and
 * spades in `high`. Sets that share no cards are joined with a bitwise or.
 */
export const LOW_BIT = Int32Array.from({ length: 52 }, (_, card) => ((card & 3) < 2 ? 1 << ((card >> 2) + 13 * (card & 1)) : 0));
export const HIGH_BIT = Int32Array.from({ length: 52 }, (_, card) => ((card & 3) < 2 ? 0 : 1 << ((card >> 2) + 13 * (card & 1))));
const ONE_SUIT = 0x1fff;

/** The mask if it holds at least five cards, otherwise 0. */
function fiveOrMore(mask: number): number {
  let rest = mask & (mask - 1); // clears the lowest bit
  rest &= rest - 1;
  rest &= rest - 1;
  rest &= rest - 1;
  return rest ? mask : 0;
}

/**
 * Scores the best five-card hand among 5 to 7 cards.
 * A higher score wins and equal scores split the pot.
 */
export function evaluate(cards: readonly Card[]): number {
  let low = 0;
  let high = 0;
  for (const card of cards) {
    low |= LOW_BIT[card]!;
    high |= HIGH_BIT[card]!;
  }
  return evaluateMasks(low, high);
}

/** The same for cards that are already packed into masks. */
export function evaluateMasks(low: number, high: number): number {
  const clubs = low & ONE_SUIT;
  const diamonds = low >> 13;
  const hearts = high & ONE_SUIT;
  const spades = high >> 13;

  // With at most seven cards, only one suit can have five.
  const flush = fiveOrMore(clubs) | fiveOrMore(diamonds) | fiveOrMore(hearts) | fiveOrMore(spades);
  if (flush) {
    const top = straightHigh(flush);
    if (top >= 0) return score(Category.straightFlush, top << 16);
  }

  // Ranks that appear at least once, twice, three times and four times.
  const all = clubs | diamonds | hearts | spades;
  const twice = (clubs & diamonds) | (hearts & spades) | ((clubs | diamonds) & (hearts | spades));
  const thrice = (clubs & diamonds & (hearts | spades)) | (hearts & spades & (clubs | diamonds));
  const quads = clubs & diamonds & hearts & spades;

  if (quads) return score(Category.fourOfAKind, (topBit(quads) << 16) | packTop(all & ~quads, 1, 4));
  if (thrice) {
    const trips = topBit(thrice);
    const pairs = twice & ~(1 << trips);
    if (pairs) return score(Category.fullHouse, (trips << 16) | (topBit(pairs) << 12));
  }
  if (flush) return score(Category.flush, packTop(flush, 5, 5));

  const top = straightHigh(all);
  if (top >= 0) return score(Category.straight, top << 16);

  if (thrice) return score(Category.threeOfAKind, (topBit(thrice) << 16) | packTop(all & ~thrice, 2, 4));
  if (twice) {
    const first = topBit(twice);
    const rest = twice & ~(1 << first);
    if (rest) {
      const second = topBit(rest);
      const kicker = packTop(all & ~(1 << first) & ~(1 << second), 1, 3);
      return score(Category.twoPair, (first << 16) | (second << 12) | kicker);
    }
    return score(Category.pair, (first << 16) | packTop(all & ~twice, 3, 4));
  }
  return score(Category.highCard, packTop(all, 5, 5));
}

export const categoryOf = (value: number): number => value >> 20;

/** Finds the five cards that make up the best hand, for highlighting at showdown. */
export function bestFive(cards: readonly Card[]): Card[] {
  const target = evaluate(cards);
  const pick: Card[] = [];
  const search = (start: number): Card[] | null => {
    if (pick.length === 5) return evaluate(pick) === target ? [...pick] : null;
    for (let i = start; i <= cards.length - (5 - pick.length); i++) {
      pick.push(cards[i]!);
      const found = search(i + 1);
      if (found) return found;
      pick.pop();
    }
    return null;
  };
  return search(0) ?? [];
}

const capitalise = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Ranks used by hand names, kept beside the score encoding. */
export function scoreRanks(value: number) {
  return { first: (value >> 16) & 15, second: (value >> 12) & 15 };
}

/** Plain-language name for a score, such as "Full house, kings over fours". */
export function describeScore(value: number): string {
  const { first, second } = scoreRanks(value);
  switch (categoryOf(value)) {
    case Category.straightFlush:
      return first === ACE ? 'Royal flush' : `${capitalise(rankName(first))}-high straight flush`;
    case Category.fourOfAKind:
      return `Four ${rankPlural(first)}`;
    case Category.fullHouse:
      return `Full house, ${rankPlural(first)} over ${rankPlural(second)}`;
    case Category.flush:
      return `${capitalise(rankName(first))}-high flush`;
    case Category.straight:
      return `${capitalise(rankName(first))}-high straight`;
    case Category.threeOfAKind:
      return `Three ${rankPlural(first)}`;
    case Category.twoPair:
      return `Two pair, ${rankPlural(first)} and ${rankPlural(second)}`;
    case Category.pair:
      return `Pair of ${rankPlural(first)}`;
    default:
      return `${capitalise(rankName(first))} high`;
  }
}

/** Plain-language name for two hole cards, such as "Pocket nines" or "Ace king suited". */
export function describeHole([a, b]: Hole): string {
  const high = Math.max(rankOf(a), rankOf(b));
  const low = Math.min(rankOf(a), rankOf(b));
  if (high === low) return `Pocket ${rankPlural(high)}`;
  const suited = (a & 3) === (b & 3) ? ' suited' : '';
  return `${capitalise(rankName(high))} ${rankName(low)}${suited}`;
}

export function describeHand(hole: Hole, board: readonly Card[]): string {
  return board.length < 3 ? describeHole(hole) : describeScore(evaluate([...hole, ...board]));
}
