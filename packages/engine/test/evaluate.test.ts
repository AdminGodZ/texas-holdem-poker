import { describe, expect, it } from 'vitest';
import {
  bestFive, type Card, categoryOf, createDeck, describeHand, describeScore, evaluate, type Hole, parseCards, shuffle,
} from '../src/index.ts';
import { seeded } from './helpers.ts';

const score = (text: string) => evaluate(parseCards(text));

describe('evaluate', () => {
  it.each([
    ['As Ks Qs Js Ts 2d 3c', 'Royal flush'],
    ['9h 8h 7h 6h 5h Ah Kd', 'Nine-high straight flush'],
    ['Ad 2d 3d 4d 5d Kh Qc', 'Five-high straight flush'],
    ['9c 9d 9h 9s Kd 2c 3h', 'Four nines'],
    ['Kc Kd Kh 4s 4d 2c 3h', 'Full house, kings over fours'],
    ['Kc Kd Kh 4s 4d 4c 3h', 'Full house, kings over fours'],
    ['Kc Kd Kh 4s 4d 9c 9h', 'Full house, kings over nines'],
    ['Ah Jh 8h 4h 2h Kd Qc', 'Ace-high flush'],
    ['Th 9c 8d 7s 6h 2c 2d', 'Ten-high straight'],
    ['Ah 2c 3d 4s 5h Kd Kc', 'Five-high straight'],
    ['7c 7d 7h Ks Qd 2c 3h', 'Three sevens'],
    ['6c 6d 3h 3s Qd Jc 9h', 'Two pair, sixes and threes'],
    ['9c 9d Kh 7s 4d 3c 2h', 'Pair of nines'],
    ['Ac Qd Th 8s 6d 3c 2h', 'Ace high'],
  ])('names %s as %s', (cards, name) => {
    expect(describeScore(score(cards))).toBe(name);
  });

  it('ranks the categories in order', () => {
    const ladder = [
      'Ac Qd Th 8s 6d', '2c 2d 5h 7s 9d', '2c 2d 3h 3s 9d', '2c 2d 2h 7s 9d', 'Ah 2c 3d 4s 5h',
      '2h 4h 6h 8h Th', '2c 2d 2h 3s 3d', '2c 2d 2h 2s 3d', 'Ah 2h 3h 4h 5h',
    ].map(score);
    expect(ladder).toEqual([...ladder].sort((a, b) => a - b));
    expect(new Set(ladder.map(categoryOf)).size).toBe(9);
  });

  it('does not wrap a straight around the ace', () => {
    expect(describeScore(score('Qh Kc Ad 2s 3h 7c 8d'))).toBe('Ace high');
  });

  it('breaks ties with kickers and ignores the sixth and seventh card', () => {
    expect(score('As Ad Kh 7s 4d 3c 2h')).toBeGreaterThan(score('Ah Ac Qh 7d 4c 3d 2s'));
    expect(score('As Ad Kh Qs Jd 3c 2h')).toBe(score('Ah Ac Kd Qc Jh 5d 4s'));
  });

  it('uses the best kicker when there are three pairs', () => {
    expect(score('Ks Kd 8h 8s 5d 5c Ah')).toBeGreaterThan(score('Kh Kc 8d 8c 5h 5s Qd'));
    expect(score('Ks Kd 8h 8s 5d 5c 2h')).toBe(score('Kh Kc 8d 8c 5h 3s 2d'));
  });

  it('matches the known number of five-card hands in each category', () => {
    const totals = new Array<number>(9).fill(0);
    const hand: Card[] = [0, 0, 0, 0, 0];
    for (let a = 0; a < 48; a++) {
      for (let b = a + 1; b < 49; b++) {
        for (let c = b + 1; c < 50; c++) {
          for (let d = c + 1; d < 51; d++) {
            for (let e = d + 1; e < 52; e++) {
              hand[0] = a; hand[1] = b; hand[2] = c; hand[3] = d; hand[4] = e;
              totals[categoryOf(evaluate(hand))]!++;
            }
          }
        }
      }
    }
    expect(totals).toEqual([1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
  });

  it('scores seven cards the same as their best five', () => {
    const random = seeded(7);
    for (let i = 0; i < 3000; i++) {
      const seven = shuffle(createDeck(), (max) => Math.floor(random() * max)).slice(0, 7);
      let best = 0;
      for (let x = 0; x < 7; x++) {
        for (let y = x + 1; y < 7; y++) {
          best = Math.max(best, evaluate(seven.filter((_, at) => at !== x && at !== y)));
        }
      }
      expect(evaluate(seven)).toBe(best);
      const five = bestFive(seven);
      expect(five).toHaveLength(5);
      expect(evaluate(five)).toBe(best);
    }
  });
});

describe('describeHand', () => {
  const hand = (hole: string, board = '') => describeHand(parseCards(hole) as unknown as Hole, parseCards(board));
  it('describes hole cards before the flop and the made hand after it', () => {
    expect(hand('9c 9d')).toBe('Pocket nines');
    expect(hand('Kh Ah')).toBe('Ace king suited');
    expect(hand('7h Td')).toBe('Ten seven');
    expect(hand('7h Td', 'Tc 2s 4d')).toBe('Pair of tens');
  });
});

describe('shuffle', () => {
  it('keeps all 52 cards and leaves the original alone', () => {
    const deck = createDeck();
    const random = seeded(1);
    const shuffled = shuffle(deck, (max) => Math.floor(random() * max));
    expect(deck).toEqual(createDeck());
    expect(shuffled).not.toEqual(deck);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(deck);
  });
});
