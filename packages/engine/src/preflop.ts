import type { BotLevel, BotView, Temper } from './bots.ts';
import type { Action } from './hand.ts';
import type { Random } from './random.ts';
import { handPercentile } from './ranges.ts';
import { atTable, defendShare, type Tendencies, TYPICAL } from './reads.ts';

/**
 * How someone plays before the flop. Shares are of all starting hands, best first, at a full table.
 * People do not work out odds here. They know which hands are worth a raise, which are worth a look,
 * and that a second or third raise means trouble.
 */
interface Opening extends Pick<Tendencies, 'open' | 'enter' | 'defend'> {
  /** Raises back when someone else has raised. */
  reraise: number;
  /** Raises back with a hand that is not good enough for it. */
  bluff: number;
}

const OPENINGS: Record<BotLevel, Opening & {
  /** How far off the bot can be about its own hand. 1 takes it for twice or half as good. */
  misjudges: number;
  /** How much it minds acting early, from 0 to 1. */
  position: number;
  /** How much it raises and calls more against people who raise a lot, from 0 to 1. */
  learns: number;
}> = {
  easy: { open: 0.13, enter: 0.6, defend: 0.46, reraise: 0.03, bluff: 0, misjudges: 0.8, position: 0, learns: 0.3 },
  medium: { open: 0.18, enter: 0.5, defend: 0.42, reraise: 0.045, bluff: 0.01, misjudges: 0.5, position: 0.5, learns: 0.5 },
  hard: { open: 0.22, enter: 0.42, defend: 0.42, reraise: 0.06, bluff: 0.03, misjudges: 0.25, position: 1, learns: 0.8 },
};

/** A temper multiplies the shares of the level, and adds its own bluffs. */
const TEMPERED: Record<Temper, Opening & { size: number }> = {
  reckless: { open: 1.35, enter: 1.2, defend: 1.15, reraise: 1.4, bluff: 0.02, size: 1.15 },
  patient: { open: 0.75, enter: 0.7, defend: 0.8, reraise: 0.7, bluff: 0, size: 1 },
  bluffer: { open: 1.15, enter: 1, defend: 1, reraise: 1, bluff: 0.05, size: 1 },
};
const EVEN: Opening & { size: number } = { open: 1, enter: 1, defend: 1, reraise: 1, bluff: 0, size: 1 };

/** Whoever puts in this share of their chips will not fold any more. */
const COMMITTED = 0.4;

/** True when calling is about all the chips, for the bot or for whoever raised. Then only the odds count. */
export function isForEverything({ legal: { callAmount }, me, others, currentBet }: BotView): boolean {
  return callAmount > 0 && (callAmount >= me.stack * COMMITTED || others.some((o) => !o.folded && o.stack === 0 && o.bet === currentBet));
}

/** What a person would do with these cards before the flop, unless the call is for everything. */
export function openingMove(view: BotView, level: BotLevel, random: Random, temper: Temper | null): Action {
  const own = OPENINGS[level];
  const tempered = temper ? TEMPERED[temper] : EVEN;
  const { legal, bigBlind, raises, me, moves } = view;
  const players = view.others.length + 1;
  const usual = atTable({ ...TYPICAL, open: own.open * tempered.open, enter: own.enter * tempered.enter, defend: own.defend * tempered.defend }, players);
  // Two players raise each other with more hands than eight do.
  const wider = atTable(TYPICAL, players).open / TYPICAL.open;
  const seat = 1 + own.position * (view.position - 0.5) * 0.6;
  const place = handPercentile(view.hole) * 2 ** ((random() * 2 - 1) * own.misjudges);

  const passive: Action = { type: legal.canCheck ? 'check' : 'call' };
  const callers = moves.filter((move) => move.type === 'call').length;
  const raiseTo = (target: number): Action => {
    if (!legal.raise) return passive;
    const step = Math.max(1, Math.round(bigBlind / 2));
    const to = Math.max(legal.raise.min, Math.round((target * tempered.size) / step) * step);
    return { type: 'raise', to: to >= legal.raise.max * COMMITTED ? legal.raise.max : to };
  };

  if (raises === 0) {
    // A raise has to get past everyone who is already in.
    if (place < usual.open * seat * 0.85 ** callers) return raiseTo(bigBlind * (2.5 + random() * 0.5 + Math.min(3, callers)));
    const cheap = legal.callAmount < bigBlind ? 1.25 : 1;
    return legal.canCheck || place < usual.enter * seat * cheap ? passive : { type: 'fold' };
  }

  const raiser = view.others.find((o) => o.bet === view.currentBet);
  // Even a beginner stops believing someone who raises every hand.
  const doubt = raiser ? Math.min(3, Math.max(0.6, raiser.tendencies.open / TYPICAL.open)) ** own.learns : 1;
  const raisedBefore = moves.some((move) => move.seat === me.seat && move.type === 'raise');
  // Every further raise takes a much better hand. After the third only the very best are left.
  const again = own.reraise * tempered.reraise * wider * doubt * ([1, 0.4][raises - 1] ?? 0.2);
  const good = raises === 1 ? usual.defend : (raisedBefore ? usual.open * 0.6 : usual.defend * 0.25) * (raises > 2 ? 0.5 : 1);
  const price = legal.callAmount / (view.pot + legal.callAmount);
  const normal = bigBlind * ([3, 9][raises - 1] ?? 20);
  const costly = Math.min(1, normal / legal.callAmount) ** 0.6;
  const stay = defendShare(price, 1, { ...usual, defend: good * doubt }) * (1 + (seat - 1) / 2) * costly;

  if (place < again) return raiseTo(view.currentBet * (raises === 1 ? 2.8 + random() * 0.4 + callers * 0.5 : 2.2 + random() * 0.2));
  // A bluff is only worth it while it is cheap and there is enough left to get away from it.
  const cheapBluff = raises === 1 && legal.callAmount <= bigBlind * 4 && me.stack > view.currentBet * 10;
  if (cheapBluff && place > again * 2 && place < 0.5 && random() < own.bluff + tempered.bluff) return raiseTo(view.currentBet * 3);
  return place < stay ? passive : { type: 'fold' };
}
