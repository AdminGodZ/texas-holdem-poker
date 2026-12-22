import { type Hole, rankOf } from './cards.ts';

/** Bill Chen's starting-hand formula, with a small tie-break on raw card strength. */
function chenScore(high: number, low: number, suited: boolean): number {
  const base = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 10][high]!;
  const tieBreak = (high * 13 + low) / 10_000;
  if (high === low) return Math.max(5, base * 2) + tieBreak;

  const gap = high - low - 1;
  let score = base + (suited ? 2 : 0) - ([0, 1, 2, 4][gap] ?? 5);
  if (gap <= 1 && high < 10) score += 1;
  return score + tieBreak;
}

const keyOf = (high: number, low: number, suited: boolean): number => (high * 13 + low) * 2 + (suited ? 1 : 0);

/** Share of all starting hands that are at least as strong: near 0 for aces, 1 for the worst hand. */
const percentiles: Float64Array = (() => {
  const classes: { key: number; score: number; combos: number }[] = [];
  for (let high = 0; high < 13; high++) {
    for (let low = 0; low <= high; low++) {
      if (high === low) {
        classes.push({ key: keyOf(high, low, false), score: chenScore(high, low, false), combos: 6 });
      } else {
        classes.push({ key: keyOf(high, low, true), score: chenScore(high, low, true), combos: 4 });
        classes.push({ key: keyOf(high, low, false), score: chenScore(high, low, false), combos: 12 });
      }
    }
  }
  classes.sort((a, b) => b.score - a.score);
  const table = new Float64Array(13 * 13 * 2);
  let seen = 0;
  for (const entry of classes) {
    seen += entry.combos;
    table[entry.key] = seen / 1326;
  }
  return table;
})();

/** 0.05 means the hand is in the best 5% of starting hands. */
export function handPercentile([a, b]: Hole): number {
  const high = Math.max(rankOf(a), rankOf(b));
  const low = Math.min(rankOf(a), rankOf(b));
  return percentiles[keyOf(high, low, high !== low && (a & 3) === (b & 3))]!;
}
