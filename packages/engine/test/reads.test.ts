import { describe, expect, it } from 'vitest';
import {
  type Action, advance, applyAction, Boards, FIRST, Habits, type HandState, narrow, parseCards, possibleHoldings, SECOND, startHand, TYPICAL,
} from '../src/index.ts';
import { call, check, fold, raise, stackedDeck } from './helpers.ts';

/** Seat 1 is on the button and acts first before the flop, seat 0 acts first after it. */
function play(board: string, ...moves: Action[]): HandState {
  let hand = startHand({
    seats: [0, 1].map((seat) => ({ seat, stack: 2000 })), button: 1, smallBlind: 10, bigBlind: 20, deck: stackedDeck(['2c 7d', '2h 7s'], board),
  });
  for (const move of moves) {
    hand = applyAction(hand, move);
    while (hand.phase === 'dealing') hand = advance(hand);
  }
  return hand;
}

describe('narrow', () => {
  const board = 'Ks 8s 5d 3c 2h';
  /** How much more likely the first holding is than the second after these moves of seat 0. */
  const compare = (moves: Action[], better: string, worse: string, trust = 1): number => {
    const hand = play(board, ...moves);
    const weights = possibleHoldings(hand.board);
    narrow(weights, hand.moves.filter((move) => move.seat === 0), new Boards(hand.board), TYPICAL, trust);
    const weight = (cards: string) => {
      const [a, b] = [...parseCards(cards)].sort((x, y) => x - y);
      return weights[FIRST.findIndex((first, i) => first === a && SECOND[i] === b)]!;
    };
    return weight(better) / weight(worse);
  };

  it('expects strong cards from someone who raises before the flop', () => {
    expect(compare([call, raise(60)], 'As Ad', '9c 4d')).toBeGreaterThan(10);
  });

  it('expects a bet to mean a good hand more often than a check does', () => {
    const bet = compare([call, check, raise(40)], 'Kc 7d', 'Jc 4d');
    const checked = compare([call, check, check], 'Kc 7d', 'Jc 4d');
    expect(bet).toBeGreaterThan(2);
    expect(checked).toBeLessThan(1);
  });

  it('gets surer with every bet that is called', () => {
    const once = compare([call, check, check, raise(40), call], 'Kc 7d', 'Jc 4d');
    const twice = compare([call, check, check, raise(40), call, check, raise(80), call], 'Kc 7d', 'Jc 4d');
    expect(once).toBeGreaterThan(3);
    expect(twice).toBeGreaterThan(once * 3);
  });

  it('knows that the best hands rarely just check before the flop', () => {
    expect(compare([call, check], 'As Ad', '9c 4d')).toBeLessThan(0.5);
  });

  it('believes less with less trust', () => {
    const moves = [call, check, raise(40)];
    expect(compare(moves, 'Kc 7d', 'Jc 4d', 0)).toBe(1);
    expect(compare(moves, 'Kc 7d', 'Jc 4d', 0.5)).toBeLessThan(compare(moves, 'Kc 7d', 'Jc 4d'));
  });
});

describe('Habits', () => {
  const name = (seat: number) => ['Ann', 'Ben'][seat];

  it('expects the usual from strangers', () => {
    const habits = new Habits();
    habits.learn(play('', fold), name);
    expect(habits.of('Cleo')).toEqual(TYPICAL);
    expect(habits.of(undefined)).toEqual(TYPICAL);
  });

  it('notices who folds, who bets and who joins in', () => {
    const habits = new Habits();
    for (let n = 0; n < 40; n++) habits.learn(play('Ks 8s 5d 3c 2h', raise(60), call, raise(80), fold), name);
    const ann = habits.of('Ann');
    const ben = habits.of('Ben');
    expect(ben.open).toBeGreaterThan(TYPICAL.open + 0.1);
    expect(ben.fold).toBeGreaterThan(1.5);
    expect(ann.bet).toBeGreaterThan(0.7);
    expect(ann.defend).toBeGreaterThan(TYPICAL.defend);
    expect(ann.fold).toBe(TYPICAL.fold);
  });

  it('follows a change of style', () => {
    const habits = new Habits();
    const betting = play('Ks 8s 5d 3c 2h', call, check, raise(40), fold);
    const checking = play('Ks 8s 5d 3c 2h', call, check, check, raise(40), fold);
    for (let n = 0; n < 300; n++) habits.learn(betting, name);
    expect(habits.of('Ann').bet).toBeGreaterThan(0.8);
    for (let n = 0; n < 100; n++) habits.learn(checking, name);
    expect(habits.of('Ann').bet).toBeLessThan(0.4);
  });
});
