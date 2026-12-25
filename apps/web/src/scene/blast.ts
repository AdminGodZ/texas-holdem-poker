import type { Layout, Point } from './layout.ts';
import type { Drama } from './rhythm.ts';

const random = (low: number, high: number): number => low + Math.random() * (high - low);
const fall = (t: number): number => 1 - (1 - t) ** 3;

/** The table is seen at an angle, so circles on it are flat. */
const FLAT = 0.66;

type Kind = 'spark' | 'splinter' | 'ember' | 'gold';

interface Bit {
  kind: Kind;
  x: number;
  y: number;
  /** Speed in pixels per second. */
  vx: number;
  vy: number;
  gravity: number;
  /** Seconds after the impact at which it appears. Gold dust falls before it. */
  born: number;
  life: number;
  size: number;
  angle: number;
  spin: number;
}

interface Puff {
  angle: number;
  reach: number;
  size: number;
  life: number;
}

/** All cracks of one hit. The root opens first, and the tips follow a moment later. */
interface Cracks {
  parts: Path2D[];
  ends: Point[];
}

interface Show {
  drama: Drama;
  /** When it hits the table, on the clock of performance.now(). */
  time: number;
  at: Point;
  /** Width of the card. Everything else is measured in it. */
  card: number;
  /** How hard it hits. 1 is a normal river. */
  force: number;
  table: Layout['table'];
  cracks: Cracks | null;
  puffs: Puff[];
  bits: Bit[];
  /** Seconds after the impact at which nothing is left to see. */
  ends: number;
}

const WARMTH: Record<Kind, readonly [string, string, string]> = {
  spark: ['#fffbe8', '#ffd27a', '#ff7a2a'],
  ember: ['#ffd58a', '#ff9a3c', '#d8481a'],
  gold: ['#fff6d6', '#ffe09a', '#e0a64a'],
  splinter: ['#8a4f2a', '#5d3018', '#3a1c0e'],
};

/** A jagged line that wanders outwards, thinner towards its end, with smaller ones splitting off. */
function crack(parts: Path2D[], ends: Point[], from: Point, angle: number, length: number, step: number, depth: number): void {
  let { x, y } = from;
  let way = angle;
  const steps = Math.max(2, Math.round(length / step));
  for (let i = 0; i < steps; i++) {
    way += random(-0.55, 0.55) + (angle - way) * 0.45;
    const long = step * random(0.6, 1.4);
    const next = { x: x + Math.cos(way) * long, y: y + Math.sin(way) * long * FLAT };
    const part = parts[Math.min(parts.length - 1, depth + Math.floor((i / steps) * 3))]!;
    part.moveTo(x, y);
    part.lineTo(next.x, next.y);
    ({ x, y } = next);
    ends.push(next);
    if (depth < 2 && Math.random() < 0.34) {
      crack(parts, ends, next, way + random(0.45, 1) * (Math.random() < 0.5 ? -1 : 1), length * random(0.22, 0.42), step * 0.8, depth + 1);
    }
  }
}

function shatter(at: Point, card: number, force: number, { ry }: Layout['table']): Cracks {
  const parts = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
  const ends: Point[] = [];
  const count = Math.round(9 + 4 * force);
  for (let i = 0; i < count; i++) {
    const angle = ((i + random(-0.32, 0.32)) / count) * Math.PI * 2;
    // They start under the card, so none of them seems to begin in the middle of the cloth.
    const from = { x: at.x + Math.cos(angle) * card * 0.3, y: at.y + Math.sin(angle) * card * 0.45 };
    crack(parts, ends, from, angle, Math.max(card, ry * 0.32) * random(1.7, 3.4) * force, card * 0.24, 0);
  }
  return { parts, ends };
}

/** A soft round spot. Drawing a finished picture is much cheaper than a new gradient for every grain. */
function glow(colour: string, size = 64): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  const light = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  light.addColorStop(0, `${colour}ff`);
  light.addColorStop(0.28, `${colour}8c`);
  light.addColorStop(1, `${colour}00`);
  context.fillStyle = light;
  context.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * What the last two board cards do to the table: cracks, shock waves and dust below the cards, sparks,
 * splinters and embers above everything. Both canvases are empty and take no memory in between.
 */
export class Blast {
  private readonly ground: HTMLCanvasElement;
  private readonly air: HTMLCanvasElement;
  private readonly spots = { ember: glow('#ff9a3c'), gold: glow('#ffe09a'), dust: glow('#b99a72'), heat: glow('#ffb35c') };
  private shows: Show[] = [];
  private ratio = 1;
  private frame = 0;

  constructor(ground: HTMLCanvasElement, air: HTMLCanvasElement) {
    this.ground = ground;
    this.air = air;
  }

  /** Call this when the card leaves the deck. `hover` is where the card floats, for the dust that falls off it. */
  start(drama: Drama, layout: Layout, at: Point & { width: number }, impact: number, force: number, hover: Point & { width: number }): void {
    const card = at.width;
    const bits = drama === 'turn' ? spinDust(hover, impact) : [];
    const show: Show = {
      drama, time: performance.now() + impact * 1000, at, card, force, table: layout.table,
      cracks: drama === 'river' ? shatter(at, card, force, layout.table) : null,
      puffs: Array.from({ length: Math.round((drama === 'river' ? 20 : 11) * force) }, () => ({
        angle: random(0, Math.PI * 2), reach: card * random(0.9, 2.5) * force, size: card * random(0.7, 1.5), life: random(0.8, 1.7),
      })),
      bits: [...bits, ...debris(drama, at, card, force)],
      ends: 0,
    };
    if (show.cracks) show.bits.push(...embers(show.cracks, card, force));
    show.ends = Math.max(drama === 'river' ? cooling(force) : 1.4, ...show.bits.map((bit) => bit.born + bit.life));
    this.shows.push(show);
    this.resize(layout);
    if (!this.frame) this.frame = requestAnimationFrame(this.step);
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
  }

  private resize({ width, height }: Layout): void {
    this.ratio = Math.min(1.5, window.devicePixelRatio || 1);
    for (const canvas of [this.ground, this.air]) {
      canvas.width = Math.round(width * this.ratio);
      canvas.height = Math.round(height * this.ratio);
    }
  }

  private readonly step = (now: number): void => {
    this.shows = this.shows.filter((show) => now < show.time + show.ends * 1000);
    if (this.shows.length === 0) {
      this.frame = 0;
      this.ground.width = this.air.width = 0;
      return;
    }
    const [ground, air] = [this.ground, this.air].map((canvas) => {
      const context = canvas.getContext('2d')!;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.scale(this.ratio, this.ratio);
      context.lineCap = 'round';
      context.lineJoin = 'round';
      return context;
    }) as [CanvasRenderingContext2D, CanvasRenderingContext2D];
    for (const show of this.shows) {
      const t = (now - show.time) / 1000;
      if (t >= 0) {
        if (show.cracks) this.drawCracks(ground, show, show.cracks, t);
        this.drawWaves(ground, air, show, t);
        this.drawDust(ground, show, t);
      }
      this.drawBits(air, show, t);
    }
    this.frame = requestAnimationFrame(this.step);
  };

  /** Red-hot at first, then they cool down and the cloth closes over them. */
  private drawCracks(context: CanvasRenderingContext2D, { at, card, force, table }: Show, { parts }: Cracks, t: number): void {
    const life = cooling(force);
    const heat = Math.max(0, 1 - t / (life * 0.86)) ** 1.5 * (0.9 + 0.1 * Math.sin(t * 31) * Math.sin(t * 17));
    const depth = Math.min(1, (life - t) / (life * 0.4));
    context.save();
    context.beginPath();
    context.ellipse(table.x, table.y, table.rx + table.rail * 0.6, table.ry + table.rail * 0.6, 0, 0, Math.PI * 2);
    context.clip();

    context.globalCompositeOperation = 'lighter';
    context.globalAlpha = heat * 0.85;
    const burn = card * (3.2 + 1.6 * force);
    context.drawImage(this.spots.heat, at.x - burn / 2, at.y - (burn * FLAT) / 2, burn, burn * FLAT);

    parts.forEach((part, i) => {
      if (t < i * 0.032) return;
      const thin = 1 - i * 0.2;
      const stroke = (mode: GlobalCompositeOperation, colour: string, width: number, alpha: number) => {
        context.globalCompositeOperation = mode;
        context.globalAlpha = alpha;
        context.strokeStyle = colour;
        context.lineWidth = card * width * thin * (0.7 + 0.3 * force);
        context.stroke(part);
      };
      stroke('source-over', '#030806', 0.075, 0.9 * depth);
      stroke('lighter', '#ff5a14', 0.27, 0.2 * heat);
      stroke('lighter', '#ff8a2a', 0.1, 0.6 * heat);
      stroke('lighter', '#ffdf9e', 0.042, Math.min(1, heat * 1.5));
      stroke('lighter', '#fffdf2', 0.02, heat ** 2);
    });
    context.restore();
  }

  /** Rings that run across the cloth, and for the river one that leaves the table and sweeps through the room. */
  private drawWaves(ground: CanvasRenderingContext2D, air: CanvasRenderingContext2D, { drama, at, card, force, table }: Show, t: number): void {
    const ring = (context: CanvasRenderingContext2D, start: number, seconds: number, reach: number, width: number, colour: string, alpha: number, soft = 1) => {
      const u = (t - start) / seconds;
      if (u < 0 || u >= 1) return;
      const radius = card * 0.5 + reach * fall(u);
      context.globalCompositeOperation = 'lighter';
      context.globalAlpha = (alpha * (1 - u) ** 1.6) / soft;
      context.strokeStyle = colour;
      context.beginPath();
      context.ellipse(at.x, at.y, radius, radius * FLAT, 0, 0, Math.PI * 2);
      // Thinner and thinner lines on top of each other look like a blurred one.
      for (let i = 1; i <= soft; i++) {
        context.lineWidth = Math.max(0.5, (width * (1 - u * 0.75) * i) / soft);
        context.stroke();
      }
    };
    if (drama === 'turn') {
      ring(ground, 0, 0.95, card * 4.6 * force, card * 0.05, '#ffe7ae', 0.95);
      ring(ground, 0, 0.95, card * 4.6 * force, card * 0.55, '#ffb75a', 0.4, 8);
      ring(ground, 0.1, 0.9, card * 2.9 * force, card * 0.025, '#fff3d0', 0.6);
      return;
    }
    const wide = table.rx * 2.3;
    ring(ground, 0, 0.62, card * 5 * force, card * 0.8, '#ffa548', 0.9, 8);
    ring(ground, 0, 0.62, card * 5 * force, card * 0.09, '#fff4d6', 1);
    ring(ground, 0.09, 0.8, card * 4 * force, card * 0.16, '#ff8a3a', 0.5);
    ring(air, 0.02, 0.95, wide, card * 1.5, '#ff9f45', 0.26 * force, 10);
    ring(air, 0.02, 0.95, wide, card * 0.06, '#fff0cc', 0.5);
    ring(air, 0.17, 1.1, wide * 0.8, card * 0.035, '#ffd592', 0.32);
  }

  private drawDust(context: CanvasRenderingContext2D, { at, card, puffs }: Show, t: number): void {
    context.globalCompositeOperation = 'source-over';
    for (const { angle, reach, size, life } of puffs) {
      const u = t / life;
      if (u >= 1) continue;
      const out = card * 0.45 + reach * (1 - Math.exp(-5 * u));
      const wide = size * (0.55 + 1.5 * fall(u));
      context.globalAlpha = 0.34 * (1 - u) ** 1.5 * Math.min(1, t / 0.05);
      context.drawImage(this.spots.dust, at.x + Math.cos(angle) * out - wide / 2, at.y + Math.sin(angle) * out * FLAT - size * 0.3 * u - wide / 2, wide, wide);
    }
  }

  private drawBits(context: CanvasRenderingContext2D, { bits, force }: Show, t: number): void {
    for (const bit of bits) {
      const age = t - bit.born;
      if (age < 0 || age >= bit.life) continue;
      const u = age / bit.life;
      const { kind, size } = bit;
      // The air slows sparks down quickly. Embers and dust sway while they drift.
      const drag = kind === 'spark' ? 2.6 : kind === 'splinter' ? 0.9 : 1.1;
      const far = (1 - Math.exp(-drag * age)) / drag;
      const sway = kind === 'ember' || kind === 'gold' ? Math.sin(age * 3.1 + bit.angle * 5) * size * 5 * u : 0;
      const x = bit.x + bit.vx * far + sway;
      const y = bit.y + bit.vy * far + (bit.gravity * age * age) / 2;
      const [hot, warm, cold] = WARMTH[kind];
      const colour = u < 0.25 ? hot : u < 0.6 ? warm : cold;
      switch (kind) {
        case 'spark': {
          const slow = Math.exp(-drag * age);
          const tail = 0.045 + 0.02 * force;
          context.globalCompositeOperation = 'lighter';
          context.globalAlpha = Math.min(1, (1 - u) * 1.8);
          context.strokeStyle = colour;
          context.lineWidth = size;
          context.beginPath();
          context.moveTo(x, y);
          context.lineTo(x - bit.vx * slow * tail, y - (bit.vy * slow + bit.gravity * age) * tail);
          context.stroke();
          break;
        }
        case 'splinter':
          context.save();
          context.translate(x, y);
          context.rotate(bit.angle + bit.spin * age);
          // Turning in the air makes them look thin and thick in turn.
          context.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(bit.spin * age * 0.8)));
          context.globalCompositeOperation = 'source-over';
          context.globalAlpha = Math.min(1, (1 - u) * 3);
          context.fillStyle = bit.spin > 0 ? hot : warm;
          context.beginPath();
          context.moveTo(-size, -size * 0.13);
          context.lineTo(size * 0.7, -size * 0.2);
          context.lineTo(size, size * 0.04);
          context.lineTo(-size * 0.6, size * 0.2);
          context.fill();
          context.restore();
          break;
        default: {
          const twinkle = 0.65 + 0.35 * Math.sin(age * 19 + bit.angle * 9);
          const wide = size * 7;
          context.globalCompositeOperation = 'lighter';
          context.globalAlpha = Math.min(1, age * 9) * (1 - u) * twinkle;
          context.drawImage(this.spots[kind], x - wide / 2, y - wide / 2, wide, wide);
          context.fillStyle = hot;
          context.beginPath();
          context.arc(x, y, size * 0.6, 0, Math.PI * 2);
          context.fill();
        }
      }
    }
  }
}

/** Seconds until the cracks have cooled down and closed. */
const cooling = (force: number): number => 1.4 + 1.5 * force;

/** Gold dust that comes off the fourth card while it spins, faster while it turns faster. */
function spinDust(hover: Point & { width: number }, impact: number): Bit[] {
  const { width } = hover;
  return Array.from({ length: 90 }, () => {
    const side = Math.random() < 0.5 ? -1 : 1;
    return {
      kind: 'gold' as const,
      x: hover.x + side * width * random(0.05, 0.52),
      y: hover.y + width * random(-0.68, 0.68),
      vx: side * width * random(0.1, 1.5),
      vy: -width * random(0, 0.7),
      gravity: width * random(0.5, 1.5),
      // Two draws added together: most of it flies off in the middle of the spin.
      born: 0.6 - impact + random(0, 0.42) + random(0, 0.42),
      life: random(0.7, 1.7),
      size: width * random(0.004, 0.011),
      angle: random(0, 6),
      spin: 0,
    };
  });
}

/** What flies off when the card hits: sparks and splinters for the river, a spray of gold for the turn. */
function debris(drama: Drama, at: Point, card: number, force: number): Bit[] {
  const from = (kind: Kind, speed: number, lift: number, bit: Pick<Bit, 'gravity' | 'life' | 'size'>): Bit => {
    const angle = random(0, Math.PI * 2);
    return {
      // Not in the very first frame, or it would all sit on top of the card.
      kind, ...bit, born: random(0.012, 0.035),
      x: at.x + Math.cos(angle) * card * 0.45,
      y: at.y + Math.sin(angle) * card * 0.6,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed * FLAT - lift,
      angle: random(0, 6), spin: random(-14, 14),
    };
  };
  const many = (count: number, make: () => Bit): Bit[] => Array.from({ length: Math.round(count) }, make);
  if (drama === 'turn') {
    return many(44 * force, () => from('gold', card * random(1.2, 4.8), card * random(0.4, 2.8), { gravity: card * 4.5, life: random(0.45, 1.15), size: card * random(0.011, 0.026) }));
  }
  return [
    ...many(120 * force, () => from('spark', card * random(4, 24) * force, card * random(0, 13), { gravity: card * 17, life: random(0.3, 1), size: card * random(0.012, 0.034) })),
    ...many(30 * force, () => from('splinter', card * random(2, 9) * force, card * random(3, 11), { gravity: card * 21, life: random(0.8, 1.35), size: card * random(0.05, 0.17) })),
  ];
}

/** They rise out of the cracks for as long as these glow. */
function embers({ ends }: Cracks, card: number, force: number): Bit[] {
  return Array.from({ length: Math.round(62 * force) }, () => {
    const at = ends[Math.floor(Math.random() * ends.length)]!;
    return {
      kind: 'ember' as const, x: at.x, y: at.y,
      vx: card * random(-0.5, 0.5), vy: -card * random(0.4, 1.7), gravity: -card * random(0.05, 0.5),
      born: random(0, 0.9 * force) ** 1.3, life: random(0.9, 1.5 + force),
      size: card * random(0.008, 0.021), angle: random(0, 6), spin: 0,
    };
  });
}
