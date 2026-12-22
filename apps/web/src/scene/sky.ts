/**
 * Colours for one moment of the night. Hands move the sky from sunset, through the stars, to dawn
 * and back, so a long game feels like a long night.
 */
const MOMENTS = [
  { at: 0, top: '#2b1f63', mid: '#93376f', low: '#ff8f4f', glow: '#ffd07a', far: '#b4526a', near: '#7c3a63', field: '#5a2448', ink: '#1c1030', rim: '#ffb36b', stars: 0.25, moon: 0 },
  { at: 0.28, top: '#10123f', mid: '#46316f', low: '#c65a7c', glow: '#f08a7c', far: '#6f4478', near: '#46306a', field: '#2c1f50', ink: '#120c2a', rim: '#e58aa0', stars: 0.7, moon: 0.35 },
  { at: 0.52, top: '#060920', mid: '#131c4a', low: '#384886', glow: '#7088cc', far: '#263262', near: '#1a2350', field: '#131a3e', ink: '#0a0c22', rim: '#8ea4e6', stars: 1, moon: 1 },
  { at: 0.8, top: '#0e1747', mid: '#3b4a83', low: '#e08c86', glow: '#ffb993', far: '#76618c', near: '#4f4a7c', field: '#2e3160', ink: '#12122f', rim: '#f0aaa0', stars: 0.5, moon: 0.5 },
  { at: 1, top: '#33528f', mid: '#b9829c', low: '#ffc889', glow: '#ffe6ae', far: '#c78d92', near: '#93688a', field: '#6a4a70', ink: '#261c40', rim: '#ffd9a0', stars: 0, moon: 0 },
] as const;

/** Hands from one sunset to the following dawn. */
const HANDS_PER_NIGHT = 36;

export const nightProgress = (handNumber: number): number => {
  const lap = (handNumber / HANDS_PER_NIGHT) % 2;
  return lap <= 1 ? lap : 2 - lap;
};

const channels = (hex: string): number[] => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

function mixColor(a: string, b: string, t: number): string {
  const [from, to] = [channels(a), channels(b)];
  return `rgb(${from.map((value, i) => Math.round(value + ((to[i]!) - value) * t)).join(' ')})`;
}

/** Colours of the sky at a point in the night, as CSS variables. Everything outdoors is drawn with them. */
export function skyVariables(progress: number): Record<string, string> {
  const index = Math.max(1, MOMENTS.findIndex((m) => m.at >= progress));
  const [last, next] = [MOMENTS[index - 1]!, MOMENTS[index]!];
  const t = (progress - last.at) / (next.at - last.at);
  const variables: Record<string, string> = {};
  for (const name of ['top', 'mid', 'low', 'glow', 'far', 'near', 'field', 'ink', 'rim'] as const) {
    variables[`--sky-${name}`] = mixColor(last[name], next[name], t);
  }
  for (const name of ['stars', 'moon'] as const) {
    variables[`--sky-${name}`] = String(last[name] + (next[name] - last[name]) * t);
  }
  return variables;
}

/** Repeatable random numbers, so the landscape looks the same on every visit. */
export function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
