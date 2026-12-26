import {
  type Action, advance, applyAction, type BotLevel, type BotView, botView, createDeck, decide, Habits, type HandState, seededRandom, shuffle,
  startHand, type Temper,
} from '../src/index.ts';
import { call, check, raise } from './helpers.ts';

export interface Character {
  level: BotLevel;
  temper: Temper;
}
export type Player = BotLevel | Character | ((view: BotView) => Action);

export const neverFolds: Player = ({ legal }) => (legal.canCheck ? check : call);
export const alwaysRaises: Player = (view) => {
  const { raise: range } = view.legal;
  return range ? raise(Math.min(range.max, Math.max(range.min, view.currentBet + view.pot))) : neverFolds(view);
};

/**
 * Plays every deal once with everyone in every seat, so nobody wins by being dealt better cards.
 * Everyone starts each hand with 100 big blinds. Returns the big blinds won per 100 hands.
 */
export function winRates(players: Player[], deals: number, seed: number): number[] {
  const random = seededRandom(seed);
  const int = (max: number) => Math.floor(random() * max);
  const habits = new Habits();
  const won = players.map(() => 0);
  for (let n = 0; n < deals; n++) {
    const deck = shuffle(createDeck(), int);
    for (let shift = 0; shift < players.length; shift++) {
      const whoIn = (seat: number) => (seat + shift) % players.length;
      const nameIn = (seat: number) => String(whoIn(seat));
      let hand: HandState = startHand({
        seats: players.map((_, seat) => ({ seat, stack: 2000 })), button: n % players.length, smallBlind: 10, bigBlind: 20, deck,
      });
      while (hand.phase !== 'complete') {
        if (hand.phase === 'dealing') {
          hand = advance(hand);
          continue;
        }
        const player = players[whoIn(hand.toAct!)]!;
        const view = botView(hand, (seat) => habits.of(nameIn(seat)));
        hand = applyAction(hand, typeof player === 'function' ? player(view)
          : typeof player === 'string' ? decide(view, player, random) : decide(view, player.level, random, player.temper));
      }
      habits.learn(hand, nameIn);
      for (const { seat, stack } of hand.players) won[whoIn(seat)]! += stack - 2000;
    }
  }
  return won.map((chips) => chips / 20 / ((deals * players.length) / 100));
}
