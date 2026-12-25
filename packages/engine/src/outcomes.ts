import type { Card, Hole } from './cards.ts';
import { evaluateMasks, HIGH_BIT, LOW_BIT } from './evaluate.ts';
import { FIRST, HIGH, HOLDING_COUNT, LOW, SECOND } from './holdings.ts';
import type { Random } from './random.ts';
import { upTo } from './reads.ts';

/** An opponent who has not folded, and what they could be holding. */
export interface Rival {
  stack: number;
  bet: number;
  total: number;
  /** How likely each holding is, on any scale. */
  weights: Float64Array;
  /** Where each holding stands among theirs, from 0 (best) to 1 (worst). They fold the worst first. */
  places: Float32Array;
}

/** Something we could do, and how the others would respond. */
export interface Plan {
  /** Chips it puts in now. */
  cost: number;
  /** The bet everyone else has to match afterwards. */
  to: number;
  /** For each rival, how often they fold to it. */
  folds: readonly number[];
}

export interface Outcomes {
  /** Share of the pot the hand wins if nobody folds. */
  equity: number;
  /** For each plan, the chips that come back on average if nobody bets again after this round. */
  returns: number[];
}

/** People do not fold at an exact line, so hands close to it can go either way. */
const FOLD_BLUR = { preflop: 0.05, later: 0.1 } as const;

const MAX_REDRAWS = 30;

/** Deals out the unknown cards many times to see how each plan turns out. */
export function playOut(
  hole: Hole,
  board: readonly Card[],
  /** Chips we have put in so far, and chips of players who folded. */
  chips: { mine: number; dead: number },
  rivals: readonly Rival[],
  plans: readonly Plan[],
  deals: number,
  random: Random,
): Outcomes {
  const blur = board.length === 0 ? FOLD_BLUR.preflop : FOLD_BLUR.later;
  const known = new Set<Card>([...hole, ...board]);
  const live: Card[] = [];
  for (let card = 0; card < 52; card++) if (!known.has(card)) live.push(card);
  let boardLow = 0;
  let boardHigh = 0;
  for (const card of board) {
    boardLow |= LOW_BIT[card]!;
    boardHigh |= HIGH_BIT[card]!;
  }
  const holeLow = LOW_BIT[hole[0]]! | LOW_BIT[hole[1]]!;
  const holeHigh = HIGH_BIT[hole[0]]! | HIGH_BIT[hole[1]]!;

  const totals = rivals.map((rival) => runningTotal(rival.weights));
  // usedIn[card] holds the last deal in which the card was drawn, so nothing has to be cleared.
  const usedIn = new Int32Array(52);
  const isUsed = (holding: number, deal: number): boolean => usedIn[FIRST[holding]!] === deal || usedIn[SECOND[holding]!] === deal;
  const holdings = new Int32Array(rivals.length);
  const scores = new Int32Array(rivals.length);
  const moods = new Float64Array(rivals.length);
  const paid = new Float64Array(rivals.length);
  const returns = plans.map(() => 0);
  let won = 0;

  for (let deal = 1; deal <= deals; deal++) {
    for (let r = 0; r < rivals.length; r++) {
      let holding = pick(totals[r]!, random);
      for (let tries = 0; tries < MAX_REDRAWS && isUsed(holding, deal); tries++) holding = pick(totals[r]!, random);
      usedIn[FIRST[holding]!] = deal;
      usedIn[SECOND[holding]!] = deal;
      holdings[r] = holding;
      moods[r] = random();
    }
    let low = boardLow;
    let high = boardHigh;
    for (let missing = 5 - board.length; missing > 0; ) {
      const card = live[Math.floor(random() * live.length)]!;
      if (usedIn[card] === deal) continue;
      usedIn[card] = deal;
      low |= LOW_BIT[card]!;
      high |= HIGH_BIT[card]!;
      missing--;
    }

    const mine = evaluateMasks(low | holeLow, high | holeHigh);
    let equals = 1;
    let lost = false;
    for (let r = 0; r < rivals.length; r++) {
      const score = evaluateMasks(low | LOW[holdings[r]!]!, high | HIGH[holdings[r]!]!);
      scores[r] = score;
      if (score > mine) lost = true;
      else if (score === mine) equals++;
    }
    if (!lost) won += 1 / equals;

    for (let p = 0; p < plans.length; p++) {
      const { cost, to, folds } = plans[p]!;
      const put = chips.mine + cost;
      let pot = put + chips.dead;
      let beatenUpTo = 0;
      let sharers = 1;
      for (let r = 0; r < rivals.length; r++) {
        const rival = rivals[r]!;
        const score = scores[r]!;
        const chance = folds[r]!;
        const stays = chance === 0 || moods[r]! < upTo(1 - chance, rival.places[holdings[r]!]!, blur);
        const adds = stays ? Math.min(Math.max(0, to - rival.bet), rival.stack) : 0;
        paid[r] = Math.min(put, rival.total + adds);
        pot += paid[r]!;
        if (!stays) continue;
        if (score > mine) beatenUpTo = Math.max(beatenUpTo, paid[r]!);
        else if (score === mine) sharers++;
      }
      if (beatenUpTo === 0) returns[p]! += pot / sharers;
      else if (beatenUpTo < put) {
        // Someone who was all in for less beats us, so only the chips above that come back.
        returns[p]! += put - beatenUpTo;
        for (let r = 0; r < rivals.length; r++) returns[p]! += Math.max(0, paid[r]! - beatenUpTo);
      }
    }
  }
  return { equity: won / deals, returns: returns.map((sum) => sum / deals) };
}

function runningTotal(weights: Float64Array): Float64Array {
  const running = new Float64Array(HOLDING_COUNT);
  let total = 0;
  for (let i = 0; i < HOLDING_COUNT; i++) running[i] = total += weights[i]!;
  return running;
}

/** Picks a holding at random, more often the more it weighs. */
function pick(running: Float64Array, random: Random): number {
  const target = random() * running[HOLDING_COUNT - 1]!;
  let low = 0;
  let high = HOLDING_COUNT - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (running[middle]! > target) high = middle;
    else low = middle + 1;
  }
  return low;
}
