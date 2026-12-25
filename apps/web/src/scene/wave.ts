import type { Point } from './layout.ts';

/** The table is seen at an angle, so circles on it are flat. */
export const FLAT = 0.66;

/** How strongly the wave loses speed on its way. 1 would be steady. */
const SLOWS = 2.4;

/** The push of air that a card drives across the table when it lands. Everything in its way asks here when it gets there. */
export class Wave {
  readonly at: Point;
  /** Pixels to the side at which it has died down. */
  readonly reach: number;
  readonly seconds: number;

  constructor(at: Point, reach: number, seconds: number) {
    this.at = at;
    this.reach = reach;
    this.seconds = seconds;
  }

  /** How far it has come after some seconds. */
  radius(t: number): number {
    return this.reach * (1 - (1 - Math.min(1, Math.max(0, t / this.seconds))) ** SLOWS);
  }

  distance({ x, y }: Point): number {
    return Math.hypot(x - this.at.x, (y - this.at.y) / FLAT);
  }

  /** Seconds until it gets to a place. */
  arrival(place: Point): number {
    return this.seconds * (1 - (1 - Math.min(0.97, this.distance(place) / this.reach)) ** (1 / SLOWS));
  }
}

/** One card that is lifted by the wave, sails for a moment and falls back into its place. */
export interface Flight {
  at: Point;
  width: number;
  /** Degrees by which the card lies turned on the table. */
  turn: number;
  /** Seconds after the wave sets off. */
  starts: number;
  seconds: number;
  /** Pixels above the table at the highest point. */
  height: number;
}

/** The share of a flight after which the card is back on the table. The rest is one small bounce. */
const LANDS = 0.84;
const TOP = 0.36;

/** How a flight looks after a share of its time: 0 when it is hit, 1 when it lies still again. */
export function flightAt(share: number): { up: number; lean: number; out: number } {
  const s = Math.min(1, Math.max(0, share));
  if (s >= LANDS) {
    const bounce = (s - LANDS) / (1 - LANDS);
    return { up: 0.075 * 4 * bounce * (1 - bounce), lean: 0, out: 0 };
  }
  // The air gets under it at once, but it comes down like something that weighs nearly nothing.
  const up = s < TOP ? 1 - (1 - s / TOP) ** 2.3 : 1 - ((s - TOP) / (LANDS - TOP)) ** 2.1;
  const way = s / LANDS;
  return {
    up,
    // The edge that the wind hits first comes up, then the card rocks once like a falling leaf.
    lean: Math.sin(way ** 0.75 * Math.PI * 2.5) * Math.exp(-1.35 * way) * (1 - way ** 3),
    out: Math.sin(way ** 0.7 * Math.PI) ** 1.2,
  };
}
