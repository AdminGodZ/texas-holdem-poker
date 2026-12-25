import { type Action, type Card, createDeck, parseCards } from '../src/index.ts';

export { seededRandom as seeded } from '../src/index.ts';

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
