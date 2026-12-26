import type { Layout } from './layout.ts';

/** Red, green and blue from 0 to 1. */
export type Colour = readonly [r: number, g: number, b: number];

export const colour = (hex: string): Colour => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as unknown as Colour;

export interface RailLook {
  /** The padding: in shade and in light. */
  leather: readonly [string, string];
  /** The polished ring inside of it: dark grain, wood, light grain. */
  wood: readonly [string, string, string];
  /** Studs, edges and the figures laid into the wood: in shade and in light. */
  metal: readonly [string, string];
  /** The colour of the lamps that shine on it. */
  lamp: string;
  /** The figure laid into the wood, in a box of 100. */
  emblem: string;
}

const NOISE = 256;
/** Soft random numbers on a square that repeats in both directions. Always the same, so no two pictures differ. */
const noise = (() => {
  let seed = 7;
  const grid = Float32Array.from({ length: NOISE * NOISE }, () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  });
  return (x: number, y: number): number => {
    const [left, top] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [x - left, y - top];
    const [sx, sy] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)];
    const [x0, x1] = [left & (NOISE - 1), (left + 1) & (NOISE - 1)];
    const [y0, y1] = [(top & (NOISE - 1)) * NOISE, ((top + 1) & (NOISE - 1)) * NOISE];
    const upper = grid[y0 + x0]! + (grid[y0 + x1]! - grid[y0 + x0]!) * sx;
    const lower = grid[y1 + x0]! + (grid[y1 + x1]! - grid[y1 + x0]!) * sx;
    return upper + (lower - upper) * sy;
  };
})();

const smooth = (low: number, high: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
};

const EMBLEM = 64;
/** How much of each spot of the figure is filled, from 0 to 255. */
function stencil(figure: string): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = EMBLEM;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.scale(EMBLEM / 100, EMBLEM / 100);
  context.fill(new Path2D(figure));
  return context.getImageData(0, 0, EMBLEM, EMBLEM).data;
}

/** Where one part of the rail ends and the next begins, from the cloth (0) to the outer edge (1). */
const PART = { lip: 0.09, wood: 0.44, bead: 0.52 };

/**
 * The rail around the cloth, lit spot by spot: a metal lip, polished wood with figures laid into it, a metal bead with
 * studs, and quilted leather. Everything bends around the table, whatever its shape. It takes a few dozen
 * milliseconds, so it is only drawn when the table changes.
 */
export function drawRail(context: CanvasRenderingContext2D, { table, unit }: Layout, look: RailLook, ratio: number): void {
  const { x: cx, y: cy, rx, ry, rail } = table;
  const [left, top] = [Math.floor((cx - rx - rail - 2) * ratio), Math.floor((cy - ry - rail - 2) * ratio)];
  const [width, height] = [Math.ceil((rx + rail + 2) * 2 * ratio), Math.ceil((ry + rail + 2) * 2 * ratio)];
  const image = context.createImageData(width, height);
  const { data } = image;

  // How far it is around the table, measured along the middle of the rail, for every angle.
  const STEPS = 1440;
  const along = new Float32Array(STEPS + 1);
  const [mx, my] = [rx + rail / 2, ry + rail / 2];
  for (let i = 1; i <= STEPS; i++) {
    const angle = ((i - 0.5) / STEPS) * Math.PI * 2;
    along[i] = along[i - 1]! + Math.hypot(mx * Math.sin(angle), my * Math.cos(angle)) * ((Math.PI * 2) / STEPS);
  }
  const around = along[STEPS]!;
  // Whole numbers of everything that repeats, so that the end meets the beginning.
  const fit = (length: number): number => around / Math.max(4, Math.round(around / length));
  const quilt = fit(rail * 0.62);
  const stud = fit(rail * 0.27);
  const inlay = around / (Math.round(around / (rail * 2.7) / 4) * 4);
  const figure = stencil(look.emblem);
  const figureSize = rail * 0.3;

  const [leatherDark, leatherLight] = look.leather.map(colour) as [Colour, Colour];
  const [grainDark, wood, grainLight] = look.wood.map(colour) as [Colour, Colour, Colour];
  const [metalDark, metalLight] = look.metal.map(colour) as [Colour, Colour];
  const lamp = colour(look.lamp);
  // Two lamps hang above the far side of the table, one on the left and one on the right.
  const LAMPS = [[-0.42, -0.5, 0.757], [0.42, -0.5, 0.757]] as const;

  /** What polished metal shows of the room around it: the lamps above, the dark floor below. */
  const shine = (nx: number, ny: number, nz: number): number => {
    const up = -2 * nz * ny;
    const side = 2 * nz * nx;
    const above = smooth(-0.25, 0.75, up);
    let light = 0.12 + 0.5 * above;
    for (const at of [-0.55, 0.55]) light += 0.75 * Math.exp(-((side - at) ** 2) * 14 - ((up - 0.62) ** 2) * 9);
    return Math.min(1.25, light);
  };

  for (let row = 0; row < height; row++) {
    const y = (top + row + 0.5) / ratio - cy;
    for (let column = 0; column < width; column++) {
      const x = (left + column + 0.5) / ratio - cx;
      // Quick tests first: most spots belong to the cloth or lie outside.
      const outer = (x / (rx + rail + 1)) ** 2 + (y / (ry + rail + 1)) ** 2;
      if (outer > 1) continue;
      const inner = (x / (rx - 1)) ** 2 + (y / (ry - 1)) ** 2;
      if (inner < 1) continue;
      // The ellipse through this spot that is `g` larger than the cloth on all sides.
      let g = rail / 2;
      for (let i = 0; i < 4; i++) {
        const [a, b] = [rx + g, ry + g];
        const [ex, ey] = [(x * x) / (a * a), (y * y) / (b * b)];
        g += (ex + ey - 1) / (2 * (ex / a + ey / b));
      }
      const [a, b] = [rx + g, ry + g];
      const [ox, oy] = [x / (a * a), y / (b * b)];
      const size = Math.hypot(ox, oy) || 1;
      const [nx, ny] = [ox / size, oy / size];
      const turn = (Math.atan2(y / b, x / a) / (Math.PI * 2) + 1) % 1;
      const at = turn * STEPS;
      const s = along[Math.floor(at)]! + (along[Math.min(STEPS, Math.floor(at) + 1)]! - along[Math.floor(at)]!) * (at % 1);
      const v = g / rail;

      let r: number;
      let gr: number;
      let bl: number;
      /** Tilt of the surface, outwards and along the rail. */
      let out = 0;
      let on = 0;
      const metal = (light: number) => {
        const m = Math.min(1, light);
        const extra = Math.max(0, light - 0.85) * 1.4;
        r = metalDark[0] * 0.5 + (metalLight[0] - metalDark[0] * 0.5) * m + extra * lamp[0];
        gr = metalDark[1] * 0.5 + (metalLight[1] - metalDark[1] * 0.5) * m + extra * lamp[1];
        bl = metalDark[2] * 0.5 + (metalLight[2] - metalDark[2] * 0.5) * m + extra * lamp[2];
      };
      const world = (): [number, number, number] => {
        const up = Math.sqrt(Math.max(0.02, 1 - out * out - on * on));
        return [nx * out - ny * on, ny * out + nx * on, up];
      };

      if (v < PART.lip) {
        out = ((v / PART.lip) * 2 - 1) * 0.88;
        metal(shine(...world()));
      } else if (v < PART.wood) {
        const w = (v - PART.lip) / (PART.wood - PART.lip);
        // The grain runs along the wood, so it is stretched in that direction.
        const wave = noise(s / (rail * 1.6), 3.1) * 1.6;
        const fine = noise(s / (rail * 0.9), w * 26 + wave * 3) * 0.6 + noise(s / (rail * 0.35), w * 60 + wave * 5) * 0.4;
        const broad = noise(s / (rail * 3.2), w * 5 + wave);
        const grain = Math.min(1, Math.max(0, fine * 0.65 + broad * 0.6 - 0.12));
        const [from, to, share] = grain < 0.5 ? [grainDark, wood, grain * 2] as const : [wood, grainLight, grain * 2 - 1] as const;
        // Slightly hollow, and the lacquer mirrors both lamps along the far side.
        out = (w * 2 - 1) * 0.26;
        const n = world();
        let lit = 0.34;
        for (const l of LAMPS) lit += 0.42 * Math.max(0, n[0] * l[0] + n[1] * l[1] + n[2] * l[2]);
        const far = Math.exp(-((Math.abs(nx) - 0.38) ** 2) * 16) * smooth(0.1, 0.8, -ny) + 0.35 * Math.exp(-((Math.abs(nx) - 0.5) ** 2) * 20) * smooth(0.2, 0.8, ny);
        const gloss = far * Math.exp(-((w - 0.36) ** 2) * 26) * 0.42;
        r = (from[0] + (to[0] - from[0]) * share) * lit + gloss * lamp[0];
        gr = (from[1] + (to[1] - from[1]) * share) * lit + gloss * lamp[1];
        bl = (from[2] + (to[2] - from[2]) * share) * lit + gloss * lamp[2];

        // Metal laid into the wood: a fine line on both sides, and a figure every now and then.
        const line = Math.max(smooth(0.035, 0.012, Math.abs(w - 0.14)), smooth(0.035, 0.012, Math.abs(w - 0.86)));
        const ds = ((s + inlay / 2) % inlay) - inlay / 2;
        const dv = (w - 0.5) * (PART.wood - PART.lip) * rail;
        const upright = ny > 0 ? 1 : -1;
        let filled = line * 0.8;
        const [fx, fy] = [ds * -upright, dv * upright].map((d) => (d / figureSize + 0.5) * EMBLEM) as [number, number];
        if (fx >= 0 && fy >= 0 && fx < EMBLEM && fy < EMBLEM) filled = Math.max(filled, figure[(Math.floor(fy) * EMBLEM + Math.floor(fx)) * 4 + 3]! / 255);
        else {
          // Small lozenges mark the way from one figure to the next.
          const near = Math.abs(((Math.abs(ds) - figureSize * 0.5) / (inlay / 2 - figureSize * 0.5)) * 3 - 1.5 - Math.round(((Math.abs(ds) - figureSize * 0.5) / (inlay / 2 - figureSize * 0.5)) * 3 - 1.5)) * (inlay / 6);
          filled = Math.max(filled, smooth(0.06, 0.04, (near * 0.45 + Math.abs(dv)) / rail) * (Math.abs(ds) > figureSize * 0.7 ? 1 : 0));
        }
        if (filled > 0.01) {
          const [wr, wg, wb] = [r, gr, bl];
          metal(0.3 + 0.45 * smooth(-0.9, 0.7, -ny) + gloss * 1.5);
          r = wr + (r! - wr) * filled;
          gr = wg + (gr! - wg) * filled;
          bl = wb + (bl! - wb) * filled;
        }
        // The lip and the bead stand higher and throw a little shade.
        const shade = smooth(0, 0.16, w) * (0.6 + 0.4 * smooth(1, 0.8, w));
        r *= shade;
        gr *= shade;
        bl *= shade;
      } else if (v < PART.bead) {
        const w = ((v - PART.wood) / (PART.bead - PART.wood)) * 2 - 1;
        out = w * 0.9;
        metal(shine(...world()));
      } else {
        const q = ((v - PART.bead) / (1 - PART.bead)) * 2 - 1;
        // Two families of seams cross each other and leave soft diamonds in between.
        const one = (s / quilt + q * 0.5) * 1 + 0.5;
        const two = (s / quilt - q * 0.5) * 1 + 0.5;
        const [p1, p2] = [one - Math.floor(one), two - Math.floor(two)];
        const [h1, h2] = [Math.sin(p1 * Math.PI), Math.sin(p2 * Math.PI)];
        const [d1, d2] = [Math.cos(p1 * Math.PI) * h2, Math.cos(p2 * Math.PI) * h1];
        const puff = Math.sqrt(h1 * h2);
        const grainy = (noise(x / unit * 1.3 + 40, y / unit * 1.3 + 40) - 0.5) * 0.16;
        out = Math.max(-0.96, Math.min(0.96, q * 0.86 - (d1 - d2) * 0.34 + grainy));
        on = Math.max(-0.7, Math.min(0.7, -(d1 + d2) * 0.42 + grainy * 0.6));
        const length = Math.hypot(out, on);
        if (length > 0.97) {
          out *= 0.97 / length;
          on *= 0.97 / length;
        }
        const n = world();
        let lit = 0.1;
        let gloss = 0;
        for (const l of LAMPS) {
          const facing = n[0] * l[0] + n[1] * l[1] + n[2] * l[2];
          lit += 0.52 * Math.max(0, facing);
          // Half way between the lamp and the eye above the table.
          const [hx, hy, hz] = [l[0], l[1], l[2] + 1];
          const half = Math.hypot(hx, hy, hz);
          gloss += Math.max(0, (n[0] * hx + n[1] * hy + n[2] * hz) / half) ** 26;
        }
        const seam = smooth(0, 0.34, puff);
        lit *= 0.35 + 0.65 * seam;
        const m = Math.min(1, lit);
        r = leatherDark[0] + (leatherLight[0] - leatherDark[0]) * m + gloss * 0.2 * lamp[0] * seam;
        gr = leatherDark[1] + (leatherLight[1] - leatherDark[1]) * m + gloss * 0.2 * lamp[1] * seam;
        bl = leatherDark[2] + (leatherLight[2] - leatherDark[2]) * m + gloss * 0.2 * lamp[2] * seam;
        // A row of studs holds the leather down.
        const ds = (((s % stud) / stud) - 0.5) * stud;
        const dv = (v - PART.bead - 0.055) * rail;
        const radius = rail * 0.058;
        const away = Math.hypot(ds, dv) / radius;
        if (away < 1.9) {
          const shade = smooth(0.9, 1.9, away);
          r *= shade;
          gr *= shade;
          bl *= shade;
        }
        if (away < 1) {
          out = (dv / radius) * 0.92;
          on = (ds / radius) * 0.92;
          metal(shine(...world()));
        }
      }

      const spot = (row * width + column) * 4;
      data[spot] = r! * 255;
      data[spot + 1] = gr! * 255;
      data[spot + 2] = bl! * 255;
      // Soft at both edges. One pixel is enough.
      data[spot + 3] = Math.min(1, Math.max(0, (rail - g) * ratio + 0.5)) * Math.min(1, Math.max(0, g * ratio + 0.5)) * 255;
    }
  }
  // Putting it down directly would wipe out what lies below.
  const layer = document.createElement('canvas');
  layer.width = width;
  layer.height = height;
  layer.getContext('2d')!.putImageData(image, 0, 0);
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.drawImage(layer, left, top);
  context.restore();
}
