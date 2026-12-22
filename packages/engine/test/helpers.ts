import { type Action, type Card, createDeck, parseCards, type Random } from '../src/index.ts';

/** Small seeded generator (mulberry32), so every test run plays the same hands. */
export function seeded(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds a deck that deals the given hole cards and board.
 * `holes` starts with the player left of the button, which is the order cards are dealt in.
 */
export function stackedDeck(holes: string[], board = ''): Card[] {
  const hands = holes.map(parseCards);
  const community = parseCards(board);
  const used = new Set([...hands.flat(), ...community]);
  const spare = createDeck().filter((card) => !used.has(card));
  const burn = (): Card => spare.shift()!;
  const fill = (index: number): Card => community[index] ?? burn();
  const deck = [
    ...hands.map((hand) => hand[0]!),
    ...hands.map((hand) => hand[1]!),
    burn(), fill(0), fill(1), fill(2),
    burn(), fill(3),
    burn(), fill(4),
  ];
  return [...deck, ...spare];
}

export const fold: Action = { type: 'fold' };
export const check: Action = { type: 'check' };
export const call: Action = { type: 'call' };
export const raise = (to: number): Action => ({ type: 'raise', to });
