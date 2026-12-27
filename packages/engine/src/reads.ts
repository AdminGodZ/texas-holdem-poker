import type { Card } from './cards.ts';
import type { HandState, Move, Street } from './hand.ts';
import { type Order, PREFLOP_ORDER, rankHoldings } from './holdings.ts';

/** How someone plays, as shares of the times they had the choice. Pre-flop shares are for a full table. */
export interface Tendencies {
  /** Raises before the flop when nobody has yet. */
  open: number;
  /** Puts in chips before the flop when nobody has raised. */
  enter: number;
  /** Stays in before the flop when someone has raised. */
  defend: number;
  /** Bets after the flop when they could check. */
  bet: number;
  /** Raises after the flop when facing a bet. */
  raise: number;
  /** Folds after the flop, compared with what is normal for the size of the bet. 0 never folds. */
  fold: number;
}

type Habit = keyof Tendencies;
const HABITS: readonly Habit[] = ['open', 'enter', 'defend', 'bet', 'raise', 'fold'];

/** What to expect from someone nobody has seen play yet. */
export const TYPICAL: Tendencies = { open: 0.24, enter: 0.52, defend: 0.42, bet: 0.42, raise: 0.12, fold: 0.95 };

/** After this many decisions, what someone did counts as much as the first guess. */
const PATIENCE: Tendencies = { open: 14, enter: 10, defend: 10, bet: 14, raise: 20, fold: 8 };

/** Older decisions count half once there are this many, so a change of style gets noticed. */
const MEMORY = 80;

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** People play more hands the fewer players there are. 1 at a full table, 1.75 with two players. */
const looseness = (players: number): number => 0.75 + 2 / players;

/** The same person's tendencies with this many players dealt in. */
export function atTable(who: Tendencies, players: number): Tendencies {
  const more = looseness(players);
  return {
    ...who,
    open: Math.min(0.9, who.open * more),
    enter: Math.min(0.97, who.enter * more),
    defend: Math.min(0.95, who.defend * more),
  };
}

/** Folding more often than this makes it profitable to bet any two cards. */
const breakEvenFolds = (bet: number, pot: number): number => bet / (bet + pot);

/** Remembers how the people at a table play. It only learns from what everyone could see. */
export class Habits {
  private readonly seen = new Map<string, Record<Habit, { did: number; could: number }>>();

  /** Adds a finished hand. `nameOf` says who sat where. */
  learn(hand: HandState, nameOf: (seat: number) => string | undefined): void {
    const more = looseness(hand.players.length);
    for (const { seat, street, type, raises, toCall, pot } of hand.moves) {
      const name = nameOf(seat);
      if (name === undefined) continue;
      if (street === 'preflop') {
        if (raises === 0) this.count(name, 'open', type === 'raise', more);
        if (raises === 0 && toCall > 0) this.count(name, 'enter', type !== 'fold', more);
        if (raises === 1 && toCall > 0) this.count(name, 'defend', type !== 'fold', more);
      } else if (toCall === 0) {
        this.count(name, 'bet', type === 'raise');
      } else {
        this.count(name, 'raise', type === 'raise');
        this.count(name, 'fold', type === 'fold', breakEvenFolds(toCall, pot - toCall));
      }
    }
  }

  of(name: string | undefined): Tendencies {
    const own = name === undefined ? undefined : this.seen.get(name);
    if (!own) return TYPICAL;
    return byHabit((habit) => (TYPICAL[habit] * PATIENCE[habit] + own[habit].did) / (PATIENCE[habit] + own[habit].could));
  }

  /** `expected` makes up for spots where everyone does this more or less often. */
  private count(name: string, habit: Habit, did: boolean, expected = 1): void {
    const own = this.seen.get(name) ?? byHabit(() => ({ did: 0, could: 0 }));
    this.seen.set(name, own);
    const tally = own[habit];
    tally.did += Number(did);
    tally.could += expected;
    if (tally.could > MEMORY) {
      tally.did /= 2;
      tally.could /= 2;
    }
  }
}

function byHabit<T>(value: (habit: Habit) => T): Record<Habit, T> {
  return Object.fromEntries(HABITS.map((habit) => [habit, value(habit)])) as Record<Habit, T>;
}

/** 1 for places well before `cut`, 0 for places well after it, and a slope in between. */
export const upTo = (cut: number, place: number, blur = 0.06): number => clamp((cut + blur - place) / (2 * blur), 0, 1);

/** Share of hands someone stays in with against a raise before the flop. */
export const defendShare = (price: number, raises: number, who: Tendencies): number =>
  clamp(who.defend * (0.36 / Math.max(0.1, price)) ** 0.8 * (raises > 1 ? 0.5 : 1), 0.04, 0.97);

/** How often someone folds to a bet after the flop. With more opponents, each of them folds more. */
export const foldShare = (bet: number, pot: number, who: Tendencies, opponents = 1): number =>
  clamp(breakEvenFolds(bet, pot) * who.fold * (1 + 0.12 * (opponents - 1)), 0.02, 0.92);

/**
 * How likely someone makes this move with a hand at `place` among everything they could still
 * have, where 0 is their best hand and 1 their worst. Never 0, because people do odd things.
 */
function likelihood(move: Move, who: Tendencies): (place: number) => number {
  const { street, type, pot, toCall, paid, raises } = move;
  const mostly = (share: number, place: number, exceptions: number, blur?: number): number =>
    exceptions + (1 - exceptions) * upTo(share, place, blur);

  if (street === 'preflop') {
    if (type === 'raise') {
      // A second raise takes a better hand than the first. So does a raise much bigger than usual, except
      // from someone who raises nearly everything.
      const huge = Math.max(1, paid / (4 * pot)) ** 0.28;
      const share = Math.max(0.01, who.open ** huge * ([1, 0.3, 0.12][raises] ?? 0.06));
      return (place) => mostly(share, place, Math.min(0.03, share * 0.12), Math.min(0.03, share * 0.4));
    }
    // Calling and checking make the very best hands less likely, because those usually raise.
    if (type === 'check') return (place) => 1 - 0.7 * upTo(who.open * 0.7, place);
    if (raises === 0) return (place) => mostly(who.enter, place, 0.05) * (1 - 0.65 * upTo(who.open * 0.8, place));
    const share = defendShare(toCall / (pot + toCall), raises, who);
    return (place) => mostly(share, place, 0.03) * (1 - 0.6 * upTo(who.open * 0.25, place, 0.03));
  }

  if (toCall === 0) {
    const strong = who.bet * (0.85 - 0.2 * Math.min(1.5, paid / pot));
    const bluffs = 0.9 * who.bet ** 1.5;
    const bets = (place: number): number => bluffs + (0.92 - bluffs) * upTo(strong, place);
    return type === 'raise' ? bets : (place) => 1 - 0.8 * bets(place);
  }
  if (type === 'raise') {
    // Raising a raise takes a much better hand than raising a bet.
    const share = who.raise * 0.5 ** (raises - 1);
    return (place) => mostly(share * 0.8, place, share * 0.2, Math.min(0.04, share * 0.4));
  }
  const stays = 1 - foldShare(toCall, pot - toCall, who);
  return (place) => mostly(stays, place, 0.04) * (1 - 0.5 * upTo(who.raise * 0.7, place, 0.04));
}

/** Ranks the holdings for each street of a board, but only when asked and only once. */
export class Boards {
  private readonly orders = new Map<Street, Order>([['preflop', PREFLOP_ORDER]]);
  private readonly board: readonly Card[];

  constructor(board: readonly Card[]) {
    this.board = board;
  }

  order(street: Street): Order {
    const known = this.orders.get(street);
    if (known) return known;
    const order = rankHoldings(this.board.slice(0, { preflop: 0, flop: 3, turn: 4, river: 5 }[street]));
    this.orders.set(street, order);
    return order;
  }
}

/** For each holding: its place among all of them by weight, from 0 (best) to 1 (worst). */
export function placesOf(weights: Float64Array, order: Order): Float32Array {
  let total = 0;
  for (const i of order) total += weights[i]!;
  const places = new Float32Array(weights.length);
  let passed = 0;
  for (const i of order) {
    places[i] = (passed + weights[i]! / 2) / total;
    passed += weights[i]!;
  }
  return places;
}

/**
 * Narrows down what a player can hold by going through their moves in this hand. Changes the
 * weights in place. `trust` 0 ignores the moves, 1 believes them fully.
 */
export function narrow(weights: Float64Array, moves: readonly Move[], boards: Boards, who: Tendencies, trust: number): void {
  for (const move of moves) {
    const order = boards.order(move.street);
    const places = placesOf(weights, order);
    const chance = likelihood(move, who);
    for (const i of order) if (weights[i]! > 0) weights[i] = weights[i]! * chance(places[i]!) ** trust;
  }
}
