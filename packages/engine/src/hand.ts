import type { Card, Hole } from './cards.ts';
import { bestFive, describeScore, evaluate } from './evaluate.ts';
import { buildPots, type Pot, splitPot } from './pots.ts';

export type Street = 'preflop' | 'flop' | 'turn' | 'river';

/**
 * betting:  waiting for the player in `toAct`
 * dealing:  the betting round is over, call `advance` for the next card or the showdown
 * complete: chips have been paid out, see `result`
 */
export type Phase = 'betting' | 'dealing' | 'complete';

/** `raise` also covers the first bet of a street. `to` is the player's total bet for the street. */
export type Action = { type: 'fold' } | { type: 'check' } | { type: 'call' } | { type: 'raise'; to: number };

export type ActionLabel = 'small blind' | 'big blind' | 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'all in';

export interface HandPlayer {
  seat: number;
  stack: number;
  hole: Hole;
  /** Chips put in on the current street. */
  bet: number;
  /** Chips put in over the whole hand. */
  total: number;
  folded: boolean;
  allIn: boolean;
  /** The bet to match when this player last acted on this street, or null if they have not acted. */
  actedAt: number | null;
  lastAction: { label: ActionLabel; amount: number } | null;
}

export interface ShownHand {
  seat: number;
  description: string;
  best: Card[];
}

export interface PotResult {
  amount: number;
  winners: { seat: number; amount: number }[];
}

export interface HandResult {
  pots: PotResult[];
  /** Empty when everyone else folded, because the winner does not have to show. */
  shown: ShownHand[];
  /** Total chips won per seat. */
  payouts: { seat: number; amount: number }[];
}

/** One decision, with what the player was facing. Everyone at the table saw it happen. */
export interface Move {
  seat: number;
  street: Street;
  type: Action['type'];
  /** Chips in the pot before the move, bets included. */
  pot: number;
  /** Chips needed to call before the move. */
  toCall: number;
  /** Chips the move put in. */
  paid: number;
  /** Bets and raises on this street before the move. */
  raises: number;
}

export interface HandState {
  /** In seat order. */
  players: HandPlayer[];
  /** Everything that was decided so far, oldest first. */
  moves: readonly Move[];
  button: number;
  smallBlind: number;
  bigBlind: number;
  street: Street;
  phase: Phase;
  board: Card[];
  deck: Card[];
  currentBet: number;
  /** Size of the last full bet or raise, which the next raise has to match. */
  minRaise: number;
  toAct: number | null;
  /** Last seat to bet or raise on any street so far. */
  aggressor: number | null;
  /** Bets and raises on the current street, not counting blinds. */
  raises: number;
  result: HandResult | null;
}

export interface LegalActions {
  canCheck: boolean;
  /** Chips needed to call, capped at the player's stack. 0 when checking is free. */
  callAmount: number;
  /** Null when the player cannot bet or raise. */
  raise: { min: number; max: number } | null;
}

export interface HandSetup {
  seats: readonly { seat: number; stack: number }[];
  button: number;
  smallBlind: number;
  bigBlind: number;
  /** Shuffled cards, dealt from the front. */
  deck: readonly Card[];
}

export class IllegalActionError extends Error {}

/** Everyone in the order they act, starting with the first player to the left of a seat. */
export const byLeftOf = <T extends { seat: number }>(players: readonly T[], seat: number): T[] => [
  ...players.filter((p) => p.seat > seat),
  ...players.filter((p) => p.seat <= seat),
];

export const playerAt = (state: HandState, seat: number): HandPlayer => {
  const player = state.players.find((p) => p.seat === seat);
  if (!player) throw new Error(`Seat ${seat} is not in this hand`);
  return player;
};

const inHand = (state: HandState): HandPlayer[] => state.players.filter((p) => !p.folded);
const canBet = (state: HandState): HandPlayer[] => state.players.filter((p) => !p.folded && !p.allIn);

export const potTotal = (state: HandState): number => state.players.reduce((sum, p) => sum + p.total, 0);

/** Pots made of chips from finished streets, leaving out bets still in front of players. */
export const collectedPots = (state: HandState): Pot[] =>
  buildPots(state.players.map((p) => ({ seat: p.seat, total: p.total - p.bet, folded: p.folded })));

/** True once nobody can bet any more but cards are still to come, so hands are turned face up. */
export const isRunout = (state: HandState): boolean =>
  state.phase === 'dealing' && inHand(state).length > 1 && canBet(state).length <= 1;

export const cloneHand = (state: HandState): HandState => ({
  ...state,
  players: state.players.map((p) => ({ ...p, lastAction: p.lastAction && { ...p.lastAction } })),
  board: [...state.board],
  deck: [...state.deck],
});

/** The dealer pulls all bets into the middle. The pots stay the same, because they count everything a player put in. */
export function collectBets(previous: HandState): HandState {
  const state = cloneHand(previous);
  for (const player of state.players) player.bet = 0;
  return state;
}

export function startHand(setup: HandSetup): HandState {
  const seats = [...setup.seats].sort((a, b) => a.seat - b.seat);
  if (seats.length < 2) throw new Error('A hand needs at least two players');
  if (seats.some((s) => !Number.isInteger(s.stack) || s.stack <= 0)) throw new Error('Every player needs chips');
  if (!seats.some((s) => s.seat === setup.button)) throw new Error('The button has to be on a player');

  const state: HandState = {
    players: seats.map(({ seat, stack }) => ({
      seat,
      stack,
      hole: [0, 0],
      bet: 0,
      total: 0,
      folded: false,
      allIn: false,
      actedAt: null,
      lastAction: null,
    })),
    moves: [],
    button: setup.button,
    smallBlind: setup.smallBlind,
    bigBlind: setup.bigBlind,
    street: 'preflop',
    phase: 'betting',
    board: [],
    deck: [...setup.deck],
    currentBet: setup.bigBlind,
    minRaise: setup.bigBlind,
    toAct: null,
    aggressor: null,
    raises: 0,
    result: null,
  };

  const order = byLeftOf(state.players, state.button);
  const firstRound = order.map(() => draw(state));
  const secondRound = order.map(() => draw(state));
  order.forEach((player, i) => {
    player.hole = [firstRound[i]!, secondRound[i]!];
  });

  // With two players the button posts the small blind and acts first before the flop.
  const headsUp = order.length === 2;
  const small = (headsUp ? order[1] : order[0])!;
  const big = (headsUp ? order[0] : order[1])!;
  putIn(small, state.smallBlind);
  small.lastAction = { label: 'small blind', amount: small.bet };
  putIn(big, state.bigBlind);
  big.lastAction = { label: 'big blind', amount: big.bet };

  passTurn(state, big.seat);
  return state;
}

export function legalActions(state: HandState): LegalActions | null {
  if (state.phase !== 'betting' || state.toAct === null) return null;
  const player = playerAt(state, state.toAct);
  const owed = Math.max(0, betToMatch(state, player) - player.bet);
  const callAmount = Math.min(owed, player.stack);

  // An all in for less than a full raise does not let players who already acted raise again.
  const reopened = player.actedAt === null || state.currentBet - player.actedAt >= state.minRaise;
  const someoneCanRespond = canBet(state).some((p) => p !== player);
  const max = player.bet + player.stack;
  const canRaise = reopened && someoneCanRespond && max > state.currentBet;

  return {
    canCheck: owed === 0,
    callAmount,
    raise: canRaise ? { min: Math.min(state.currentBet + state.minRaise, max), max } : null,
  };
}

/** Applies the action of the player whose turn it is and returns the new state. */
export function applyAction(previous: HandState, action: Action): HandState {
  const legal = legalActions(previous);
  if (!legal || previous.toAct === null) throw new IllegalActionError('No action is expected right now');

  const state = cloneHand(previous);
  const player = playerAt(state, previous.toAct);

  switch (action.type) {
    case 'fold':
      player.folded = true;
      player.lastAction = { label: 'fold', amount: 0 };
      break;
    case 'check':
      if (!legal.canCheck) throw new IllegalActionError('There is a bet to call');
      player.lastAction = { label: 'check', amount: 0 };
      break;
    case 'call':
      if (legal.canCheck) throw new IllegalActionError('There is nothing to call');
      putIn(player, legal.callAmount);
      player.lastAction = { label: player.allIn ? 'all in' : 'call', amount: player.bet };
      break;
    case 'raise': {
      if (!legal.raise) throw new IllegalActionError('You cannot raise right now');
      const { min, max } = legal.raise;
      if (!Number.isInteger(action.to) || action.to < min || action.to > max) {
        throw new IllegalActionError(`Raise to between ${min} and ${max}`);
      }
      const isBet = state.currentBet === 0;
      state.minRaise = Math.max(state.minRaise, action.to - state.currentBet);
      state.currentBet = action.to;
      state.aggressor = player.seat;
      state.raises++;
      putIn(player, action.to - player.bet);
      player.lastAction = { label: player.allIn ? 'all in' : isBet ? 'bet' : 'raise', amount: player.bet };
      break;
    }
  }

  const before = playerAt(previous, player.seat);
  const { street, raises } = previous;
  state.moves = [...previous.moves, {
    seat: player.seat, street, type: action.type, pot: potTotal(previous), toCall: legal.callAmount, paid: before.stack - player.stack, raises,
  }];
  player.actedAt = state.currentBet;
  passTurn(state, player.seat);
  return state;
}

/** Deals the next street, or settles the hand after the river. */
export function advance(previous: HandState): HandState {
  if (previous.phase !== 'dealing') throw new Error('The betting round is still open');
  const state = cloneHand(previous);
  if (state.street === 'river') {
    settle(state);
    return state;
  }

  draw(state); // burn card
  const next = { preflop: 'flop', flop: 'turn', turn: 'river' } as const;
  state.street = next[state.street];
  const cards = state.street === 'flop' ? 3 : 1;
  for (let i = 0; i < cards; i++) state.board.push(draw(state));

  state.currentBet = 0;
  state.minRaise = state.bigBlind;
  state.raises = 0;
  for (const player of state.players) {
    player.bet = 0;
    player.actedAt = null;
    player.lastAction = null;
  }
  state.phase = 'betting';
  passTurn(state, state.button);
  return state;
}

function draw(state: HandState): Card {
  const card = state.deck.shift();
  if (card === undefined) throw new Error('The deck is empty');
  return card;
}

function putIn(player: HandPlayer, amount: number): void {
  const chips = Math.min(amount, player.stack);
  player.stack -= chips;
  player.bet += chips;
  player.total += chips;
  player.allIn = player.stack === 0;
}

/** What a player has to match. Against all-in opponents only, that is never more than they put in. */
function betToMatch(state: HandState, player: HandPlayer): number {
  const others = inHand(state).filter((p) => p !== player);
  if (others.some((p) => !p.allIn)) return state.currentBet;
  return Math.max(0, ...others.map((p) => p.bet));
}

function passTurn(state: HandState, fromSeat: number): void {
  if (inHand(state).length > 1) {
    const contested = canBet(state).length > 1;
    const next = byLeftOf(state.players, fromSeat).find(
      (p) =>
        !p.folded && !p.allIn && ((contested && p.actedAt === null) || p.bet < betToMatch(state, p)),
    );
    if (next) {
      state.toAct = next.seat;
      return;
    }
  }

  state.toAct = null;
  returnUncalledBet(state);
  if (inHand(state).length === 1) settle(state);
  else state.phase = 'dealing';
}

/** Gives back the part of the biggest bet that nobody matched. */
function returnUncalledBet(state: HandState): void {
  const [top, second] = [...state.players].sort((a, b) => b.total - a.total) as [HandPlayer, HandPlayer];
  const excess = top.total - second.total;
  if (excess <= 0) return;
  top.total -= excess;
  top.bet -= excess;
  top.stack += excess;
  top.allIn = false;
}

function settle(state: HandState): void {
  const contenders = inHand(state);
  const pots = buildPots(state.players);
  const scores = new Map<number, number>();
  const shown: ShownHand[] = [];

  if (contenders.length > 1) {
    for (const player of contenders) {
      const cards = [...player.hole, ...state.board];
      const value = evaluate(cards);
      scores.set(player.seat, value);
      shown.push({ seat: player.seat, description: describeScore(value), best: bestFive(cards) });
    }
  }

  const payouts = new Map<number, number>();
  const results = pots.map(({ amount, eligible }): PotResult => {
    const best = Math.max(...eligible.map((seat) => scores.get(seat) ?? 0));
    const winners = byLeftOf(state.players, state.button)
      .map((p) => p.seat)
      .filter((seat) => eligible.includes(seat) && (scores.get(seat) ?? 0) === best);
    const shares = [...splitPot(amount, winners)].map(([seat, share]) => ({ seat, amount: share }));
    for (const share of shares) payouts.set(share.seat, (payouts.get(share.seat) ?? 0) + share.amount);
    return { amount, winners: shares };
  });

  for (const [seat, amount] of payouts) {
    const player = playerAt(state, seat);
    player.stack += amount;
    player.allIn = false;
  }

  state.phase = 'complete';
  state.toAct = null;
  state.result = {
    pots: results,
    shown,
    payouts: [...payouts].map(([seat, amount]) => ({ seat, amount })),
  };
}
