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

// Reused between calls. The evaluator is synchronous, so this is safe and avoids garbage.
const counts = new Uint8Array(13);
const suitMasks = new Uint16Array(4);
const suitCounts = new Uint8Array(4);

/**
 * Scores the best five-card hand among 5 to 7 cards.
 * A higher score wins and equal scores split the pot.
 */
export function evaluate(cards: readonly Card[]): number {
  counts.fill(0);
  suitMasks.fill(0);
  suitCounts.fill(0);

  let all = 0;
  for (const card of cards) {
    const rank = card >> 2;
    const suit = card & 3;
    counts[rank]!++;
    suitCounts[suit]!++;
    suitMasks[suit]! |= 1 << rank;
    all |= 1 << rank;
  }

  let flushMask = 0;
  for (let suit = 0; suit < 4; suit++) {
    if (suitCounts[suit]! >= 5) flushMask = suitMasks[suit]!;
  }

  if (flushMask) {
    const high = straightHigh(flushMask);
    if (high >= 0) return score(Category.straightFlush, high << 16);
  }

  let quads = -1;
  let trips = -1;
  let pairs = 0;
  for (let rank = ACE; rank >= 0; rank--) {
    const count = counts[rank]!;
    if (count === 4 && quads < 0) quads = rank;
    else if (count === 3 && trips < 0) trips = rank;
    else if (count >= 2) pairs |= 1 << rank;
  }

  if (quads >= 0) {
    return score(Category.fourOfAKind, (quads << 16) | packTop(all & ~(1 << quads), 1, 4));
  }
  if (trips >= 0 && pairs) {
    return score(Category.fullHouse, (trips << 16) | (topBit(pairs) << 12));
  }
  if (flushMask) return score(Category.flush, packTop(flushMask, 5, 5));

  const high = straightHigh(all);
  if (high >= 0) return score(Category.straight, high << 16);

  if (trips >= 0) {
    return score(Category.threeOfAKind, (trips << 16) | packTop(all & ~(1 << trips), 2, 4));
  }
  if (pairs) {
    const first = topBit(pairs);
    const rest = pairs & ~(1 << first);
    if (rest) {
      const second = topBit(rest);
      const kicker = packTop(all & ~(1 << first) & ~(1 << second), 1, 3);
      return score(Category.twoPair, (first << 16) | (second << 12) | kicker);
    }
    return score(Category.pair, (first << 16) | packTop(all & ~(1 << first), 3, 4));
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
