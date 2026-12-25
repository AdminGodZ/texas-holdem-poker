import { describe, expect, it } from 'vitest';
import {
  FIRST, handPercentile, type Hole, HOLDING_COUNT, type Order, parseCards, possibleHoldings, PREFLOP_ORDER, rankHoldings, SECOND,
} from '../src/index.ts';

const hole = (text: string) => parseCards(text) as unknown as Hole;

/** Share of holdings ranked before this one. */
function place(order: Order, cards: string): number {
  const wanted = new Set(parseCards(cards));
  const at = order.findIndex((i) => wanted.has(FIRST[i]!) && wanted.has(SECOND[i]!));
  expect(at, cards).toBeGreaterThanOrEqual(0);
  return at / order.length;
}

describe('handPercentile', () => {
  it('puts strong hands first', () => {
    expect(handPercentile(hole('As Ah'))).toBeLessThan(0.01);
    expect(handPercentile(hole('Ks As'))).toBeLessThan(0.05);
    expect(handPercentile(hole('7c 2d'))).toBeGreaterThan(0.9);
    expect(handPercentile(hole('9c 8c'))).toBeLessThan(handPercentile(hole('9c 8d')));
  });
});

describe('holdings', () => {
  it('covers every pair of cards once', () => {
    const pairs = new Set(Array.from(FIRST, (first, i) => `${first} ${SECOND[i]}`));
    expect(pairs.size).toBe(HOLDING_COUNT);
    expect(PREFLOP_ORDER).toHaveLength(HOLDING_COUNT);
    expect(place(PREFLOP_ORDER, 'As Ah')).toBeLessThan(0.01);
    expect(place(PREFLOP_ORDER, '7c 2d')).toBeGreaterThan(0.9);
  });

  it('leaves out holdings with cards that are already visible', () => {
    const left = possibleHoldings(parseCards('As Ks Qd'));
    expect(left.reduce((sum, weight) => sum + weight, 0)).toBe((49 * 48) / 2);
    expect(rankHoldings(parseCards('As Ks Qd 2c 3c'))).toHaveLength((47 * 46) / 2);
  });

  it('ranks by the best five cards on the river', () => {
    const order = rankHoldings(parseCards('Ks 8s 5d 6c 2h'));
    const places = ['9h 7h', 'Kd Kc', 'Ac Kd', 'Ac 8c', 'As Qs', '4s 3d'].map((cards) => place(order, cards));
    // 4-3 makes a straight with 2-5-6, which only 7-4 and 9-7 beat.
    expect(places[5]).toBeLessThan(places[1]!);
    expect(places.slice(0, 5)).toEqual(places.slice(0, 5).sort((a, b) => a - b));
  });

  it('moves draws up while there are cards to come', () => {
    const flop = rankHoldings(parseCards('Ks 8s 5d'));
    expect(place(flop, 'Qs Js')).toBeLessThan(place(flop, 'Qh Jh') - 0.15);
    expect(place(flop, '7h 6h')).toBeLessThan(place(flop, 'Jh 4h'));
    expect(place(flop, 'Ac Kd')).toBeLessThan(place(flop, 'Qs Js'));
  });
});
