import { describe, expect, it } from 'vitest';
import { type Hole, parseCards, winChances } from '../src/index.ts';
import { seeded } from './helpers.ts';

const hands = (...text: string[]) => text.map((cards) => parseCards(cards) as unknown as Hole);
const chances = (cards: Hole[], board = '') => winChances(cards, parseCards(board), seeded(5));

describe('winChances', () => {
  it.each([
    [['As Ah', 'Ks Kh'], '', [0.826, 0.174]],
    [['As Ks', 'Qd Qh'], '', [0.46, 0.54]],
    [['Ad Kd', 'Ah Kh'], '', [0.5, 0.5]],
    [['As Ah', '9c 8c'], '7c 6d 2c', [0.437, 0.563]],
  ])('knows the chances of %j on "%s"', (cards, board, expected) => {
    const found = chances(hands(...cards), board);
    expected.forEach((chance, i) => expect(found[i]).toBeCloseTo(chance, 1.9));
    expect(found.reduce((a, b) => a + b)).toBeCloseTo(1);
  });

  it('counts the cards that help when one is left', () => {
    // Nine hearts make the flush. None of them pairs the board, so 9 of 44 cards win.
    expect(chances(hands('As Ac', 'Kh Qh'), '2h 7h 9c 4s')[1]).toBeCloseTo(9 / 44);
  });

  it('is certain once nothing can change any more', () => {
    expect(chances(hands('As Ah', 'Ks Kh'), 'Ac Ad 7c')).toEqual([1, 0]);
    expect(chances(hands('2s 3h', '2c 3d'), 'As Ks Qd Jc Th')).toEqual([0.5, 0.5]);
  });
});
