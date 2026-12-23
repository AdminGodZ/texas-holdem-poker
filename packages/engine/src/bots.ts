import type { Card, Hole } from './cards.ts';
import { ANY_TWO, estimateEquity, type OpponentRange, type Random } from './equity.ts';
import { type Action, type HandState, type LegalActions, legalActions, playerAt, potTotal, type Street } from './hand.ts';
import { handPercentile } from './ranges.ts';

export const BOT_LEVELS = ['easy', 'medium', 'hard'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

/** Everything a bot may use to decide. It only holds what a person in the same seat could see. */
export interface BotView {
  hole: Hole;
  board: Card[];
  street: Street;
  pot: number;
  bigBlind: number;
  currentBet: number;
  bet: number;
  stack: number;
  raises: number;
  legal: LegalActions;
  /** True if this bot made the last bet or raise. */
  hasInitiative: boolean;
  /** 0 acts first after the flop, 1 acts last. */
  position: number;
  opponents: { bet: number; total: number; allIn: boolean; isAggressor: boolean }[];
}

/** Builds the bot's view. Other players' cards and the deck are left out on purpose. */
export function botView(state: HandState): BotView {
  const legal = legalActions(state);
  if (!legal || state.toAct === null) throw new Error('It is not a bot turn');
  const me = playerAt(state, state.toAct);
  const live = [
    ...state.players.filter((p) => p.seat > state.button),
    ...state.players.filter((p) => p.seat <= state.button),
  ].filter((p) => !p.folded);
  return {
    hole: me.hole,
    board: [...state.board],
    street: state.street,
    pot: potTotal(state),
    bigBlind: state.bigBlind,
    currentBet: state.currentBet,
    bet: me.bet,
    stack: me.stack,
    raises: state.raises,
    legal,
    hasInitiative: state.aggressor === me.seat,
    position: live.length > 1 ? live.indexOf(me) / (live.length - 1) : 1,
    opponents: live
      .filter((p) => p !== me)
      .map((p) => ({ bet: p.bet, total: p.total, allIn: p.allIn, isAggressor: state.aggressor === p.seat })),
  };
}

/**
 * Every level plays more hands than a careful player would. Bots that fold their way through the
 * evening are correct and no fun, so the levels differ in how well they play a hand, not in how few.
 */
interface Style {
  iterations: number;
  /** Random error added to the bot's read of its own hand. */
  misread: number;
  /** Uses betting to narrow down what opponents hold. */
  readsOpponents: boolean;
  /** Share of hands played in first position, and how much is added on the button. */
  open: number;
  openLate: number;
  /** Share of opening hands that are raised instead of just called. */
  openRaise: number;
  callRaise: number;
  reraise: number;
  /** Extra win chance wanted before calling. Negative means calling too much. */
  callMargin: number;
  /** How far above an even share the win chance has to be for a value bet. */
  valueEdge: number;
  bluff: number;
}

const STYLES: Record<BotLevel, Style> = {
  easy: {
    iterations: 150,
    misread: 0.14,
    readsOpponents: false,
    open: 0.7,
    openLate: 0.1,
    openRaise: 0.15,
    callRaise: 0.6,
    reraise: 0.015,
    callMargin: -0.1,
    valueEdge: 0.42,
    bluff: 0.04,
  },
  medium: {
    iterations: 400,
    misread: 0.05,
    readsOpponents: false,
    open: 0.44,
    openLate: 0.14,
    openRaise: 0.5,
    callRaise: 0.46,
    reraise: 0.035,
    callMargin: -0.02,
    valueEdge: 0.3,
    bluff: 0.1,
  },
  hard: {
    iterations: 900,
    misread: 0,
    readsOpponents: true,
    open: 0.38,
    openLate: 0.26,
    openRaise: 0.75,
    callRaise: 0.44,
    reraise: 0.06,
    callMargin: -0.04,
    valueEdge: 0.24,
    bluff: 0.26,
  },
};

export function decide(view: BotView, level: BotLevel, random: Random): Action {
  const style = STYLES[level];
  return view.street === 'preflop' ? preflop(view, style, random) : postflop(view, style, random);
}

const passive = (view: BotView): Action => (view.legal.canCheck ? { type: 'check' } : { type: 'fold' });
const stay = (view: BotView): Action => (view.legal.canCheck ? { type: 'check' } : { type: 'call' });

/** Raises to roughly `target`, kept within the rules. Goes all in rather than leaving crumbs behind. */
function raiseTo(view: BotView, target: number): Action {
  const { raise } = view.legal;
  if (!raise) return stay(view);
  const step = Math.max(1, Math.round(view.bigBlind / 2));
  let to = Math.round(target / step) * step;
  to = Math.min(raise.max, Math.max(raise.min, to));
  if (to >= raise.max * 0.8) to = raise.max;
  return { type: 'raise', to };
}

function preflop(view: BotView, style: Style, random: Random): Action {
  const { legal, bigBlind, currentBet, opponents, position } = view;
  const wobble = (random() - 0.5) * style.misread;
  const strength = Math.max(0, handPercentile(view.hole) + wobble);
  const headsUp = opponents.length === 1;
  const stackInBlinds = (view.stack + view.bet) / bigBlind;

  // Short stacks have no room to play later streets, so it is all in or fold.
  if (style.readsOpponents && stackInBlinds <= 10) {
    const pushRange = view.raises > 0 ? 0.16 : headsUp ? 0.5 : 0.16 + 0.2 * position;
    if (strength <= pushRange) return legal.raise ? { type: 'raise', to: legal.raise.max } : stay(view);
    return passive(view);
  }

  if (view.raises === 0) {
    const range = headsUp ? Math.max(style.open, 0.7) : style.open + style.openLate * position;
    const limpers = opponents.filter((o) => o.bet >= bigBlind).length;
    if (strength > range) return passive(view);
    const raises = strength <= range * style.openRaise || (legal.canCheck && random() < style.bluff);
    return raises ? raiseTo(view, bigBlind * (2.5 + limpers + random() * 0.5)) : stay(view);
  }

  const escalation = 1 / view.raises; // each extra raise asks for a much better hand
  const reraise = style.reraise * (headsUp ? 2.5 : 1) * escalation;
  const price = legal.callAmount / (view.pot + legal.callAmount);
  const discount = Math.max(0.4, Math.min(2, 0.33 / Math.max(price, 0.05)));
  const callRange = Math.min(0.85, style.callRaise * (headsUp ? 1.8 : 1) * escalation * discount);
  const bigCommitment = legal.callAmount > view.stack * 0.35;

  if (strength <= reraise) return raiseTo(view, currentBet * (3 + random() * 0.4));
  const bluffs = style.readsOpponents && view.raises === 1 && strength > callRange && strength < callRange + 0.08;
  if (bluffs && random() < style.bluff && !bigCommitment) return raiseTo(view, currentBet * 3);
  if (strength <= (bigCommitment ? callRange * 0.4 : callRange)) return stay(view);
  return passive(view);
}

function postflop(view: BotView, style: Style, random: Random): Action {
  const { legal, pot, opponents } = view;
  const ranges = opponents.map((o): OpponentRange => (style.readsOpponents ? readRange(view, o) : ANY_TWO));
  const noise = (random() - 0.5) * 2 * style.misread;
  const equity = estimateEquity(view.hole, view.board, ranges, style.iterations, random) + noise;

  const evenShare = 1 / (opponents.length + 1);
  const valueLine = evenShare + (1 - evenShare) * style.valueEdge;
  const betSize = (share: number): Action => raiseTo(view, view.currentBet + (pot + legal.callAmount) * share);

  if (legal.canCheck) {
    if (equity >= valueLine) {
      // Sometimes check a big hand to let others catch up or bluff.
      if (equity > 0.9 && view.street !== 'river' && random() < 0.2) return { type: 'check' };
      return betSize(0.45 + 0.35 * Math.min(1, equity) + random() * 0.1);
    }
    const spot = (view.hasInitiative ? 1.6 : 0.6) * (0.6 + view.position * 0.8) * (2 / (opponents.length + 1));
    const canStillImprove = view.street !== 'river' && equity > evenShare * 0.6;
    if (random() < style.bluff * spot * (canStillImprove ? 1.3 : 0.7)) return betSize(0.4 + random() * 0.25);
    return { type: 'check' };
  }

  const price = legal.callAmount / (pot + legal.callAmount);
  const raiseLine = Math.max(valueLine + 0.14 + 0.06 * view.raises, 0.6);
  if (legal.raise && equity >= raiseLine) return betSize(0.6 + random() * 0.4);
  if (equity >= price + style.callMargin) {
    const semiBluff = view.street !== 'river' && view.raises === 1 && opponents.length === 1 && equity < 0.45;
    if (legal.raise && semiBluff && random() < style.bluff * 0.35) return betSize(0.7);
    return { type: 'call' };
  }
  return { type: 'fold' };
}

/** Guesses an opponent's range from the chips they have put in, not from their cards. */
function readRange(view: BotView, opponent: BotView['opponents'][number]): OpponentRange {
  const before = (opponent.total - opponent.bet) / view.bigBlind;
  const preflop = before > 12 ? 0.15 : before > 5 ? 0.28 : before > 1.5 ? 0.45 : 0.75;
  if (opponent.bet === 0) return { preflop, airFrequency: 1 };

  const potBefore = Math.max(1, view.pot - view.bet - view.opponents.reduce((sum, o) => sum + o.bet, 0));
  const pressure = opponent.bet / potBefore;
  const air = opponent.isAggressor ? 0.45 : 0.5;
  return { preflop, airFrequency: Math.max(0.12, air - 0.2 * Math.min(1.5, pressure) - 0.1 * (view.raises - 1)) };
}
