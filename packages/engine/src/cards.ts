/**
 * A card is an integer from 0 to 51: `rank * 4 + suit`.
 * Integers keep the hand evaluator fast enough for bots to simulate thousands of deals.
 */
export type Card = number;

export type Hole = readonly [Card, Card];

/** Returns a whole number in the range [0, max). */
export type RandomInt = (max: number) => number;

export const SUITS = ['clubs', 'diamonds', 'hearts', 'spades'] as const;
export type Suit = (typeof SUITS)[number];

const RANK_CHARS = '23456789TJQKA';
const SUIT_CHARS = 'cdhs';

const RANK_NAMES = [
  'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace',
] as const;

/** 0 is a two, 12 is an ace. */
export const rankOf = (card: Card): number => card >> 2;
export const suitOf = (card: Card): Suit => SUITS[card & 3]!;

export const rankName = (rank: number): string => RANK_NAMES[rank] ?? 'unknown';
export const rankPlural = (rank: number): string => (rank === 4 ? 'sixes' : `${rankName(rank)}s`);

/** The label printed in the corner of a card, such as "10" or "K". */
export const rankLabel = (card: Card): string => {
  const char = RANK_CHARS[rankOf(card)]!;
  return char === 'T' ? '10' : char;
};

export const cardName = (card: Card): string => `${rankName(rankOf(card))} of ${suitOf(card)}`;

/** Parses shorthand such as "As" (ace of spades) or "Td" (ten of diamonds). */
export function parseCard(text: string): Card {
  const rank = RANK_CHARS.indexOf(text[0] ?? '');
  const suit = SUIT_CHARS.indexOf(text[1] ?? '');
  if (text.length !== 2 || rank < 0 || suit < 0) throw new Error(`Not a card: "${text}"`);
  return rank * 4 + suit;
}

export const parseCards = (text: string): Card[] => text.trim().split(/\s+/).filter(Boolean).map(parseCard);

export const createDeck = (): Card[] => Array.from({ length: 52 }, (_, card) => card);

/** Fisher-Yates shuffle. Every order is equally likely as long as `randomInt` is uniform. */
export function shuffle(cards: readonly Card[], randomInt: RandomInt): Card[] {
  const deck = [...cards];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const swap = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = swap;
  }
  return deck;
}
