import type { Card, Hole } from './cards.ts';
import { type Action, byLeftOf, type HandState, type LegalActions, legalActions, type Move, playerAt, potTotal, type Street } from './hand.ts';
import { possibleHoldings } from './holdings.ts';
import { type Plan, playOut, type Rival } from './outcomes.ts';
import { isForEverything, openingMove } from './preflop.ts';
import type { Random } from './random.ts';
import { handPercentile } from './ranges.ts';
import { atTable, Boards, defendShare, foldShare, narrow, placesOf, type Tendencies, TYPICAL } from './reads.ts';

export const BOT_LEVELS = ['easy', 'medium', 'hard'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

/** What kind of player a bot is. The level says how well it plays, this says how it likes to play. */
export const TEMPERS = ['reckless', 'patient', 'bluffer'] as const;
export type Temper = (typeof TEMPERS)[number];

export interface SeenPlayer {
  seat: number;
  stack: number;
  /** Chips put in on this street, and over the whole hand. */
  bet: number;
  total: number;
  folded: boolean;
  tendencies: Tendencies;
}

/** Everything a bot may use to decide. It only holds what a person in the same seat could see. */
export interface BotView {
  hole: Hole;
  board: Card[];
  street: Street;
  pot: number;
  bigBlind: number;
  currentBet: number;
  raises: number;
  legal: LegalActions;
  moves: readonly Move[];
  me: SeenPlayer;
  /** Everyone else who was dealt in. */
  others: SeenPlayer[];
  /** 0 acts first after the flop, 1 acts last. */
  position: number;
}

/**
 * Builds the bot's view. Other players' cards and the deck are left out on purpose.
 * `tendencies` tells how the player in a seat has played so far.
 */
export function botView(state: HandState, tendencies: (seat: number) => Tendencies = () => TYPICAL): BotView {
  const legal = legalActions(state);
  if (!legal || state.toAct === null) throw new Error('It is not a bot turn');
  const me = playerAt(state, state.toAct);
  const live = byLeftOf(state.players, state.button).filter((p) => !p.folded);
  const seen = ({ seat, stack, bet, total, folded }: typeof me): SeenPlayer => ({
    seat, stack, bet, total, folded, tendencies: tendencies(seat),
  });
  return {
    hole: me.hole,
    board: [...state.board],
    street: state.street,
    pot: potTotal(state),
    bigBlind: state.bigBlind,
    currentBet: state.currentBet,
    raises: state.raises,
    legal,
    moves: state.moves,
    me: seen(me),
    others: state.players.filter((p) => p !== me).map(seen),
    position: live.length > 1 ? live.indexOf(me) / (live.length - 1) : 1,
  };
}

/**
 * Before the flop, bots go by their cards and by what usually is worth a raise, see `openingMove`. From
 * then on all levels think the same way: guess what the others hold, imagine how each option turns out
 * and take the best one. They differ in how well they do it. None of them waits for good cards only,
 * because bots that fold their way through the evening are correct and no fun.
 */
interface Style {
  /** How many times the rest of the hand is imagined. */
  deals: number;
  /** How much the others' betting says about their cards, from 0 to 1. */
  trust: number;
  /** Adjusts to how each person has played so far. */
  learns: boolean;
  /** Error when comparing options, as a share of the pot. It also makes the bot harder to read. */
  wobble: number;
  /** Extra appeal of calling and of betting, as shares of the pot. */
  curiosity: number;
  nerve: number;
  /** How much it hurts to risk a big part of all chips, as a share of what the move costs. */
  caution: number;
}

const STYLES: Record<BotLevel, Style> = {
  easy: { deals: 150, trust: 0.6, learns: false, wobble: 0.1, curiosity: 0.05, nerve: -0.12, caution: 0.35 },
  medium: { deals: 400, trust: 0.7, learns: false, wobble: 0.08, curiosity: 0.04, nerve: -0.05, caution: 0.2 },
  hard: { deals: 1000, trust: 1, learns: true, wobble: 0.03, curiosity: 0.02, nerve: 0, caution: 0.1 },
};

/** Before the flop there is only one thing to compare, so all levels are equally careful. */
const PREFLOP_CAUTION = 0.2;

/** What a temper adds to the style of a level. */
interface Quirk extends Pick<Style, 'curiosity' | 'nerve'> {
  /** Extra appeal of betting with next to nothing, as a share of the pot. */
  bluff: number;
  /** Bets are this much bigger. */
  size: number;
}

const QUIRKS: Record<Temper, Quirk> = {
  reckless: { curiosity: 0.02, nerve: 0.08, bluff: 0.06, size: 1.2 },
  patient: { curiosity: -0.04, nerve: -0.03, bluff: -0.1, size: 1 },
  bluffer: { curiosity: -0.02, nerve: 0.02, bluff: 0.3, size: 1.05 },
};
const NO_QUIRK: Quirk = { curiosity: 0, nerve: 0, bluff: 0, size: 1 };
/** Good players have their habits under better control. */
const CONTROL: Record<BotLevel, number> = { easy: 1, medium: 1, hard: 0.6 };

interface Opponent extends Rival {
  seat: number;
  who: Tendencies;
}

export function decide(view: BotView, level: BotLevel, random: Random, temper: Temper | null = null): Action {
  const style = STYLES[level];
  const quirk = temper ? QUIRKS[temper] : NO_QUIRK;
  const much = CONTROL[level];
  const { legal, me, pot } = view;
  if (view.street === 'preflop' && !isForEverything(view)) return openingMove(view, level, random, temper);
  const opponents = readOpponents(view, style);
  const plan = (cost: number, to: number): Plan => ({
    cost, to, folds: opponents.map((o) => foldChance(view, o, to, opponents.length)),
  });
  const options: { action: Exclude<Action, { type: 'fold' }>; plan: Plan }[] = [
    { action: { type: legal.canCheck ? 'check' : 'call' }, plan: plan(legal.callAmount, view.currentBet) },
    ...raiseSizes(view, random, 1 + (quirk.size - 1) * much).map((to) => ({ action: { type: 'raise' as const, to }, plan: plan(to - me.bet, to) })),
  ];

  const dead = view.others.reduce((sum, o) => sum + (o.folded ? o.total : 0), 0);
  const { equity, returns } = playOut(
    view.hole, view.board, { mine: me.total, dead }, opponents, options.map((o) => o.plan), style.deals, random,
  );

  const later = laterBetting(view, equity);
  const hunch = () => (random() - 0.5) * 2 * style.wobble;
  // Lying works best with nothing to lose and few people to convince.
  const bluff = (quirk.bluff * Math.max(0, 1 - 2.5 * equity)) / opponents.length;
  const lean = { check: 0, call: style.curiosity + quirk.curiosity * much, raise: style.nerve + (quirk.nerve + bluff) * much };
  const mood = { stay: hunch(), raise: hunch() };
  let best: Action = { type: 'fold' };
  let most = legal.canCheck ? -Infinity : 0;
  options.forEach(({ action, plan: { cost } }, i) => {
    const kind = action.type;
    const noMoreBetting = cost >= me.stack || opponents.every((o) => o.stack === 0);
    const appeal = lean[kind] + (kind === 'raise' ? mood.raise : mood.stay) + (random() - 0.5) * 0.04;
    // Nobody likes to risk everything on a small edge. With few chips left, there is less to be careful about.
    const fear = (view.street === 'preflop' ? PREFLOP_CAUTION : style.caution) * cost * (cost / me.stack) * Math.min(1, me.stack / (40 * view.bigBlind));
    const value = returns[i]! * (noMoreBetting ? 1 : later) - cost + pot * appeal - fear;
    if (value > most) {
      most = value;
      best = action;
    }
  });
  return best;
}

/** Works out what everyone who is still in the hand could be holding. */
function readOpponents(view: BotView, style: Style): Opponent[] {
  const boards = new Boards(view.board);
  const possible = possibleHoldings([...view.hole, ...view.board]);
  // Everybody knows what it means to put in all chips before the flop, and notices who does it all the time.
  const allChips = view.street === 'preflop';
  const trust = allChips ? 1 : style.trust;
  return view.others.filter((o) => !o.folded).map(({ seat, stack, bet, total, tendencies }) => {
    const who = atTable(style.learns || allChips ? tendencies : TYPICAL, view.others.length + 1);
    const weights = possible.slice();
    narrow(weights, view.moves.filter((move) => move.seat === seat), boards, who, trust);
    return { seat, stack, bet, total, who, weights, places: placesOf(weights, boards.order(view.street)) };
  });
}

/** How often an opponent folds if the bet to match becomes `to`. */
function foldChance(view: BotView, { seat, stack, bet, who }: Opponent, to: number, opponents: number): number {
  const toCall = Math.min(to - bet, stack);
  if (toCall <= 0) return 0;
  const potBefore = view.pot + Math.max(0, to - view.me.bet) - toCall;
  const own = view.moves.filter((move) => move.seat === seat && move.paid > 0);

  if (view.street !== 'preflop') {
    // Whoever has put in chips since the flop likes their hand, and likes it even more after betting now.
    const invested = own.filter((move) => move.street !== 'preflop').length;
    return foldShare(toCall, potBefore, who, opponents) * 0.7 ** invested * (bet > 0 ? 0.7 : 1);
  }
  if (to <= view.bigBlind) return 1 - who.enter;
  const raises = view.raises + (to > view.currentBet ? 1 : 0);
  // The more often someone has raised, the less they believe a raise back.
  if (own.some((move) => move.type === 'raise')) return raises >= 4 ? 0.08 : raises === 3 ? 0.35 : 0.5;
  const share = defendShare(toCall / (potBefore + 2 * toCall), raises, who);
  return 1 - Math.min(0.97, share * (own.length > 0 ? 1.9 : 1));
}

/** A few raises worth thinking about, as total bets. Empty if raising is not possible. */
function raiseSizes(view: BotView, random: Random, bigger: number): number[] {
  const { legal: { raise, callAmount }, currentBet, bigBlind } = view;
  const between = (low: number, high: number): number => (low + random() * (high - low)) * bigger;
  const potAfterCall = view.pot + callAmount;
  const targets: number[] = [];
  if (view.street === 'preflop') {
    targets.push(currentBet * between(2.2, 2.8));
  } else {
    const shares = currentBet > 0 ? [between(0.4, 0.55), between(0.65, 0.85)] : [between(0.3, 0.4), between(0.5, 0.65)];
    // A bet as big as the pot is for later, when it is clearer who has what.
    if (currentBet === 0 && view.street !== 'flop') shares.push(between(0.75, 0.95));
    targets.push(...shares.map((share) => currentBet + potAfterCall * share));
  }

  if (!raise) return [];
  const sizes = new Set<number>();
  const step = Math.max(1, Math.round(bigBlind / 2));
  for (const target of targets) {
    const to = Math.min(raise.max, Math.max(raise.min, Math.round(target / step) * step));
    // All in rather than leaving crumbs behind.
    sizes.add(to >= raise.max * 0.8 ? raise.max : to);
  }
  if (raise.max <= currentBet + potAfterCall * (view.street === 'preflop' ? 3 : 1.1)) sizes.add(raise.max);
  return [...sizes];
}

/**
 * How much of its fair share a hand collects when there is more betting to come. Strong hands and
 * acting last win extra, weak hands often have to give up before the end.
 */
function laterBetting(view: BotView, equity: number): number {
  if (view.street === 'river') return 1;
  if (view.street === 'preflop') return 1 - 0.4 * handPercentile(view.hole) + 0.15 * view.position;
  return 0.92 + 0.2 * equity + 0.06 * view.position;
}
