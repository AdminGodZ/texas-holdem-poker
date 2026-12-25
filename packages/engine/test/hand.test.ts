import { describe, expect, it } from 'vitest';
import {
  type Action, advance, applyAction, buildPots, cloneHand, collectedPots, createDeck, type HandSetup, type HandState,
  IllegalActionError, isRunout, legalActions, playerAt, potTotal, shuffle, splitPot, startHand,
} from '../src/index.ts';
import { call, check, fold, raise, seeded, stackedDeck } from './helpers.ts';

const start = (stacks: number[], options: Partial<HandSetup> = {}): HandState =>
  startHand({
    seats: stacks.map((stack, seat) => ({ seat, stack })),
    button: 0,
    smallBlind: 10,
    bigBlind: 20,
    deck: createDeck(),
    ...options,
  });

const play = (state: HandState, ...actions: Action[]): HandState => actions.reduce(applyAction, state);

const finish = (state: HandState): HandState => {
  let current = state;
  while (current.phase === 'dealing') current = advance(current);
  return current;
};

const stacks = (state: HandState): number[] => state.players.map((p) => p.stack);

describe('blinds and turn order', () => {
  it('posts blinds left of the button and starts with the next player', () => {
    const hand = start([1000, 1000, 1000, 1000]);
    expect(hand.players.map((p) => p.bet)).toEqual([0, 10, 20, 0]);
    expect(hand.toAct).toBe(3);
  });

  it('has the button post the small blind and act first with two players', () => {
    let hand = start([1000, 1000]);
    expect(hand.players.map((p) => p.bet)).toEqual([10, 20]);
    expect(hand.toAct).toBe(0);
    hand = advance(play(hand, call, check));
    expect(hand.street).toBe('flop');
    expect(hand.toAct).toBe(1);
  });

  it('gives the big blind the option to raise when everyone just calls', () => {
    const hand = play(start([1000, 1000, 1000]), call, call);
    expect(hand.toAct).toBe(2);
    expect(legalActions(hand)).toEqual({ canCheck: true, callAmount: 0, raise: { min: 40, max: 1000 } });
    expect(play(hand, check).phase).toBe('dealing');
  });

  it('starts later streets left of the button and skips folded players', () => {
    const hand = advance(play(start([1000, 1000, 1000, 1000]), call, call, fold, check));
    expect(hand.toAct).toBe(2);
    expect(hand.board).toHaveLength(3);
  });

  it('works with gaps between seats', () => {
    const hand = startHand({
      seats: [{ seat: 1, stack: 500 }, { seat: 3, stack: 500 }, { seat: 5, stack: 500 }],
      button: 5, smallBlind: 10, bigBlind: 20, deck: createDeck(),
    });
    expect(playerAt(hand, 1).bet).toBe(10);
    expect(playerAt(hand, 3).bet).toBe(20);
    expect(hand.toAct).toBe(5);
  });
});

describe('betting rules', () => {
  it('requires a raise to be at least as big as the last one', () => {
    const hand = play(start([1000, 1000, 1000]), raise(70));
    expect(legalActions(hand)?.raise).toEqual({ min: 120, max: 1000 });
    expect(() => play(hand, raise(119))).toThrow(IllegalActionError);
    expect(play(hand, raise(120)).currentBet).toBe(120);
  });

  it('rejects actions that do not make sense', () => {
    const hand = start([1000, 1000, 1000]);
    expect(() => play(hand, check)).toThrow(IllegalActionError);
    expect(() => play(hand, raise(1001))).toThrow(IllegalActionError);
    expect(() => play(hand, raise(50.5))).toThrow(IllegalActionError);
    expect(() => play(hand, raise(Number.NaN))).toThrow(IllegalActionError);
    expect(() => play(play(hand, call, call), call)).toThrow(IllegalActionError);
    expect(() => applyAction(finish(play(hand, fold, fold)), check)).toThrow(IllegalActionError);
  });

  it('keeps a record of every move', () => {
    const hand = play(advance(play(start([1000, 1000]), call, check)), raise(40), fold);
    expect(hand.moves).toEqual([
      { seat: 0, street: 'preflop', type: 'call', pot: 30, toCall: 10, paid: 10, raises: 0 },
      { seat: 1, street: 'preflop', type: 'check', pot: 40, toCall: 0, paid: 0, raises: 0 },
      { seat: 1, street: 'flop', type: 'raise', pot: 40, toCall: 0, paid: 40, raises: 0 },
      { seat: 0, street: 'flop', type: 'fold', pot: 80, toCall: 40, paid: 0, raises: 1 },
    ]);
  });

  it('does not change the state passed in', () => {
    const hand = start([1000, 1000, 1000]);
    const before = cloneHand(hand);
    play(hand, raise(60));
    expect(hand).toEqual(before);
  });

  it('does not reopen betting after an all in for less than a full raise', () => {
    // Seat 0 raises to 100 (a raise of 80). Seat 1 is all in for 150, only 50 more.
    let hand = play(start([1000, 150, 1000]), raise(100), raise(150));
    expect(hand.toAct).toBe(2);
    expect(legalActions(hand)?.raise?.min).toBe(230);
    hand = play(hand, call);
    expect(hand.toAct).toBe(0);
    expect(legalActions(hand)).toEqual({ canCheck: false, callAmount: 50, raise: null });
  });

  it('reopens betting once several short all ins add up to a full raise', () => {
    // Seat 3 raises by 80 to 100. Two short all ins bring it to 190, which is 90 more than seat 3 bet.
    const reopened = play(start([190, 1000, 1000, 1000, 140]), raise(100), raise(140), raise(190), call, fold);
    expect(reopened.toAct).toBe(3);
    expect(legalActions(reopened)?.raise).toEqual({ min: 270, max: 1000 });
  });

  it('lets a player call all in for less than the bet', () => {
    const hand = play(start([1000, 1000, 60]), raise(200), fold);
    expect(legalActions(hand)).toEqual({ canCheck: false, callAmount: 40, raise: null });
    const done = play(hand, call);
    expect(playerAt(done, 2).allIn).toBe(true);
    expect(playerAt(done, 0).total).toBe(60);
    expect(isRunout(done)).toBe(true);
  });

  it('does not allow a raise when every opponent is all in', () => {
    const hand = play(start([1000, 200]), raise(100), raise(200));
    expect(legalActions(hand)).toEqual({ canCheck: false, callAmount: 100, raise: null });
  });

  it('skips betting when the big blind cannot cover the small blind', () => {
    const hand = start([1000, 5]);
    expect(hand.phase).toBe('dealing');
    expect(potTotal(hand)).toBe(10);
    expect(playerAt(hand, 0).stack).toBe(995);
  });

  it('only asks the small blind to match what an all-in big blind put in', () => {
    const hand = start([1000, 15]);
    expect(legalActions(hand)).toEqual({ canCheck: false, callAmount: 5, raise: null });
  });
});

describe('finishing a hand', () => {
  it('pays the last player standing and returns the uncalled bet without showing cards', () => {
    const hand = play(start([1000, 1000, 1000]), raise(300), fold, fold);
    expect(hand.phase).toBe('complete');
    expect(stacks(hand)).toEqual([1030, 990, 980]);
    expect(hand.result).toEqual({
      pots: [{ amount: 50, winners: [{ seat: 0, amount: 50 }] }],
      shown: [],
      payouts: [{ seat: 0, amount: 50 }],
    });
  });

  it('plays a full hand to showdown', () => {
    // Dealt in order: seat 1, seat 2, seat 0.
    const deck = stackedDeck(['Ks Kd', '7c 2d', 'As Qs'], 'Ah 8c 5d 3h Tc');
    let hand = play(start([1000, 1000, 1000], { deck }), raise(60), call, fold);
    hand = play(advance(hand), check, raise(100), call);
    hand = play(advance(hand), check, check);
    hand = play(advance(hand), check, check);
    hand = advance(hand);
    expect(stacks(hand)).toEqual([1180, 840, 980]);
    expect(hand.result?.shown.map((s) => s.description).sort()).toEqual(['Pair of aces', 'Pair of kings']);
  });

  it('splits the pot when the board plays, with the odd chip left of the button', () => {
    const deck = stackedDeck(['2c 3d', '4c 4d', '2d 3c'], 'As Ks Qs Js Ts');
    let hand = play(start([1000, 1000, 1000], { deck, smallBlind: 5, bigBlind: 15 }), call, fold, check);
    for (let i = 0; i < 3; i++) hand = play(advance(hand), check, check);
    hand = advance(hand);
    expect(hand.result?.payouts).toEqual([{ seat: 2, amount: 18 }, { seat: 0, amount: 17 }]);
  });

  it('settles a main pot and side pots between three all-in players', () => {
    const deck = stackedDeck(['Ks Kd', 'Qc Qd', 'As Ad'], '2h 7c 9d 3h 5s');
    // Seat 0 has aces with 100, seat 1 kings with 300, seat 2 queens with 1000.
    const hand = finish(play(start([100, 300, 1000], { deck }), raise(100), raise(300), call));
    expect(hand.result?.pots).toEqual([
      { amount: 300, winners: [{ seat: 0, amount: 300 }] },
      { amount: 400, winners: [{ seat: 1, amount: 400 }] },
    ]);
    expect(stacks(hand)).toEqual([300, 400, 700]);
  });

  it('deals the remaining cards without betting once everyone is all in', () => {
    let hand = play(start([500, 500]), raise(500), call);
    expect(isRunout(hand)).toBe(true);
    for (const cards of [3, 4, 5]) {
      hand = advance(hand);
      expect(hand.board).toHaveLength(cards);
      expect(hand.phase).toBe('dealing');
    }
    expect(advance(hand).phase).toBe('complete');
  });
});

describe('pots', () => {
  it('keeps folded chips in the pot without letting that player win', () => {
    expect(buildPots([
      { seat: 0, total: 100, folded: false },
      { seat: 1, total: 60, folded: true },
      { seat: 2, total: 100, folded: false },
    ])).toEqual([{ amount: 260, eligible: [0, 2] }]);
  });

  it('gives folded chips above every remaining stack to the last pot', () => {
    expect(buildPots([
      { seat: 0, total: 50, folded: false },
      { seat: 1, total: 100, folded: true },
      { seat: 2, total: 100, folded: true },
      { seat: 3, total: 50, folded: false },
    ])).toEqual([{ amount: 300, eligible: [0, 3] }]);
  });

  it('leaves out bets that are still in front of players', () => {
    const hand = play(advance(play(start([1000, 1000]), call, check)), raise(50));
    expect(collectedPots(hand)).toEqual([{ amount: 40, eligible: [0, 1] }]);
    expect(potTotal(hand)).toBe(90);
  });

  it('hands out odd chips one at a time', () => {
    expect([...splitPot(101, [3, 0, 1])]).toEqual([[3, 34], [0, 34], [1, 33]]);
  });
});

describe('random play', () => {
  it('never loses or creates chips and always finishes', () => {
    const random = seeded(42);
    const int = (max: number) => Math.floor(random() * max);
    for (let n = 0; n < 4000; n++) {
      const count = 2 + int(5);
      const seats = Array.from({ length: count }, (_, seat) => ({ seat, stack: 1 + int(n % 2 ? 60 : 2000) }));
      const total = seats.reduce((sum, s) => sum + s.stack, 0);
      let hand = startHand({
        seats, button: int(count), smallBlind: 10, bigBlind: 20, deck: shuffle(createDeck(), int),
      });
      for (let steps = 0; hand.phase !== 'complete'; steps++) {
        expect(steps).toBeLessThan(500);
        if (hand.phase === 'dealing') {
          hand = advance(hand);
        } else {
          const legal = legalActions(hand);
          if (!legal) throw new Error('Betting without a legal action');
          const options: Action[] = [legal.canCheck ? check : call];
          if (random() < 0.3) options.push(fold);
          if (legal.raise) {
            const { min, max } = legal.raise;
            expect(min).toBeLessThanOrEqual(max);
            options.push(raise(min + int(max - min + 1)), raise(max));
          }
          hand = applyAction(hand, options[int(options.length)]!);
        }
        const chips = hand.players.reduce((sum, p) => sum + p.stack, 0);
        expect(chips + (hand.phase === 'complete' ? 0 : potTotal(hand))).toBe(total);
        expect(hand.players.every((p) => p.stack >= 0)).toBe(true);
      }
    }
  });
});
