/** Returns a number in the range [0, 1). */
export type Random = () => number;

/**
 * Small, fast generator (mulberry32) for simulating deals and for repeatable tests. The same seed
 * always gives the same numbers, so real cards must never be shuffled with it.
 */
export function seededRandom(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
