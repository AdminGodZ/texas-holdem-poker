import type { Suit } from '@poker/engine';
import type { Layout, Point } from './layout.ts';
import type { Drama } from './rhythm.ts';
import { SUIT_PATHS } from './suits.ts';
import { type Look, LOOKS } from './venues.ts';
import { FLAT, type Flight, flightAt, type Wave } from './wave.ts';

const random = (low: number, high: number): number => low + Math.random() * (high - low);
const slowing = (t: number): number => 1 - (1 - t) ** 3;
const many = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: Math.round(count) }, (_, i) => make(i));
type Light = Look['light'];

/** A grain of gold that glows while it drifts. */
interface Mote {
  x: number;
  y: number;
  /** Speed in pixels per second. */
  vx: number;
  vy: number;
  gravity: number;
  /** Seconds after the impact at which it appears. Some fall before it. */
  born: number;
  life: number;
  size: number;
  angle: number;
}

/** A thin streak of air that rides behind the front of the wave. */
interface Streak {
  angle: number;
  /** How far behind the front it flies, as a share of the way. */
  behind: number;
  /** Seconds of the way that it covers from tail to tip. */
  long: number;
  bend: number;
  width: number;
  light: number;
  /** Pixels that it rises off the table on its way. */
  rises: number;
}

interface Puff {
  angle: number;
  behind: number;
  size: number;
  life: number;
  light: number;
}

export interface Blow {
  drama: Drama;
  suit: Suit;
  /** Seconds until the card hits the table. */
  impact: number;
  /** How hard it hits. 1 is a normal river. */
  force: number;
  slot: Point & { width: number };
  /** Where the card floats before that. */
  held: Point & { width: number };
  wave: Wave;
  /** Seconds after the impact at which the wave sets off. */
  waits: number;
  flights: Flight[];
}

interface Show extends Blow {
  /** When it hits the table, on the clock of performance.now(). */
  time: number;
  table: Layout['table'];
  unit: number;
  motes: Mote[];
  streaks: Streak[];
  puffs: Puff[];
  /** How strong the front of the wave is, once around it. */
  gusts: number[];
  /** Seconds after the impact at which nothing is left to see. */
  ends: number;
}

/** A soft round spot. Drawing a finished picture is much cheaper than a new gradient for every grain. */
function spot(colour: string, size = 64): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  const light = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, alpha] of [[0, 1], [0.14, 0.72], [0.36, 0.28], [0.66, 0.06], [1, 0]] as const) light.addColorStop(at, `rgb(${colour} / ${alpha})`);
  context.fillStyle = light;
  context.fillRect(0, 0, size, size);
  return canvas;
}

/** The blurred shadow of a card, 100 wide in a picture of 200 by 240. */
function cardShadow(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 200;
  canvas.height = 240;
  const context = canvas.getContext('2d')!;
  // The shape itself stays outside the picture, so only its shadow is drawn. Firefox and Chromium blur this alike.
  context.shadowColor = '#000';
  context.shadowBlur = 26;
  context.shadowOffsetX = 400;
  context.beginPath();
  context.roundRect(-350, 50, 100, 140, 9);
  context.fill();
  return canvas;
}

/** The suits stand upright in a box of 100. Here the middle of the box is the middle of the figure. */
function crestOf(suit: Suit): Path2D {
  const path = new Path2D();
  path.addPath(new Path2D(SUIT_PATHS[suit]), new DOMMatrix().translate(-50, -50));
  return path;
}

/**
 * What the last two board cards do to the table. The turn throws the light of its suit onto the cloth, the
 * river sends a wave of air through everything. Shadows, ripples and dust lie below the cards, wind and gold
 * dust fly above them. Both canvases are empty and take no memory in between.
 */
export class Blast {
  private readonly ground: HTMLCanvasElement;
  private readonly air: HTMLCanvasElement;
  private light = LOOKS.saloon.light;
  private gold = spot(this.light.dust);
  private readonly dust = spot('226 214 188');
  private readonly shadow = cardShadow();
  /** Air has no edges: it is drawn small and then stretched over the picture, which leaves it soft. */
  private readonly mist = document.createElement('canvas');
  private shows: Show[] = [];
  private ratio = 1;
  private frame = 0;

  constructor(ground: HTMLCanvasElement, air: HTMLCanvasElement) {
    this.ground = ground;
    this.air = air;
  }

  /** Every place has its own light. */
  dress(light: Light): void {
    if (light === this.light) return;
    this.light = light;
    this.gold = spot(light.dust);
  }

  /** Call this when the card leaves the deck. */
  start(blow: Blow, layout: Layout): void {
    const { drama, impact, waits, wave, flights } = blow;
    const river = drama === 'river';
    const motes = river ? sweptGold(blow) : [...spinDust(blow), ...spray(blow)];
    this.shows.push({
      ...blow, motes, time: performance.now() + impact * 1000, table: layout.table, unit: layout.unit,
      streaks: river ? streaks(blow, layout.unit) : [],
      puffs: river ? puffs(blow) : [],
      gusts: many(9, (i) => (i % 2 ? random(0.25, 0.6) : random(0.75, 1))),
      ends: Math.max(
        river ? waits + wave.seconds : CREST,
        ...motes.map((mote) => mote.born + mote.life),
        ...flights.map((flight) => waits + flight.starts + flight.seconds),
      ),
    });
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
    this.mist.width = Math.round(width * MIST);
    this.mist.height = Math.round(height * MIST);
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
      context.lineCap = context.lineJoin = 'round';
      return context;
    }) as [CanvasRenderingContext2D, CanvasRenderingContext2D];
    for (const show of this.shows) {
      const t = (now - show.time) / 1000;
      const blowing = t - show.waits;
      if (show.drama === 'river') {
        if (t >= 0) this.drawBurst(ground, show, t);
        if (blowing > 0) {
          this.drawRipples(ground, show, blowing);
          this.drawPuffs(ground, show, blowing);
        }
        this.drawAir(air, show, t);
      } else if (t >= 0) this.drawCrests(ground, show, t);
      else this.drawPool(ground, show, t);
      if (blowing > 0) this.drawShadows(ground, show, blowing);
      this.drawMotes(air, show, t);
    }
    this.frame = requestAnimationFrame(this.step);
  };

  /** The light of the fourth card falls on the cloth while it spins, but not on the cards that lie on it. */
  private drawPool(context: CanvasRenderingContext2D, { held, impact }: Show, t: number): void {
    const risen = Math.min(1, Math.max(0, (t + impact - 0.35) / 0.6));
    const wide = held.width * (3.4 + 0.25 * Math.sin((t + impact) * 5));
    context.globalCompositeOperation = 'lighter';
    context.globalAlpha = 0.62 * risen * Math.min(1, -t / 0.12);
    context.drawImage(this.gold, held.x - wide / 2, held.y - wide * 0.42, wide, wide);
  }

  /** The suit of the fourth card spreads across the cloth as a figure of light, twice, like rings on water. */
  private drawCrests(context: CanvasRenderingContext2D, { suit, slot, force, table }: Show, t: number): void {
    const crest = crestOf(suit);
    const { lines } = this.light;
    context.save();
    onCloth(context, table);
    context.globalCompositeOperation = 'lighter';
    const pool = slot.width * 5.2;
    context.globalAlpha = 0.5 * (1 - t / CREST) ** 2;
    context.drawImage(this.gold, slot.x - pool / 2, slot.y - (pool * FLAT) / 2, pool, pool * FLAT);
    for (const [start, reach, light] of [[0, 5, 1], [0.13, 3.3, 0.5]] as const) {
      const u = (t - start) / (CREST - start);
      if (u <= 0 || u >= 1) continue;
      const size = (slot.width * (0.5 + reach * force * (1 - (1 - u) ** 3.4))) / 100;
      const alpha = light * Math.min(1, u / 0.05) * (1 - u) ** 1.25;
      context.save();
      context.translate(slot.x, slot.y);
      context.scale(size, size * 0.8);
      context.globalAlpha = alpha * 0.13;
      context.fillStyle = lines[2];
      context.fill(crest);
      // Thinner and thinner lines on top of each other look like a glow. They keep their width while the figure grows.
      for (const [width, strength, colour] of [[0.3, 0.1, lines[0]], [0.17, 0.16, lines[1]], [0.08, 0.32, lines[2]], [0.022, 0.95, lines[3]]] as const) {
        context.globalAlpha = alpha * strength;
        context.strokeStyle = colour;
        context.lineWidth = (width * slot.width) / size;
        context.stroke(crest);
      }
      context.restore();
    }
    context.restore();
  }

  private drawAir(context: CanvasRenderingContext2D, show: Show, t: number): void {
    const blowing = t - show.waits;
    if (t < 0 ? t < -BREATH : blowing <= 0 || blowing >= show.wave.seconds) return;
    const mist = this.mist.getContext('2d')!;
    mist.setTransform(1, 0, 0, 1, 0, 0);
    mist.clearRect(0, 0, this.mist.width, this.mist.height);
    mist.scale(MIST, MIST);
    if (t < 0) this.drawBreath(mist, show, t);
    else {
      this.drawFront(mist, show, blowing);
      this.drawStreaks(mist, show, blowing);
    }
    context.globalCompositeOperation = 'source-over';
    context.globalAlpha = 1;
    context.imageSmoothingQuality = 'high';
    context.drawImage(this.mist, 0, 0, this.mist.width / MIST, this.mist.height / MIST);
  }

  /** Before the blow the air is drawn towards the card that is held up. */
  private drawBreath(context: CanvasRenderingContext2D, { held, streaks, force }: Show, t: number): void {
    const u = (t + BREATH) / (BREATH - 0.1);
    if (u <= 0 || u >= 1) return;
    context.globalCompositeOperation = 'lighter';
    context.fillStyle = this.light.lines[2];
    streaks.forEach(({ angle, behind, width }, i) => {
      if (i % 3 === 2) return;
      const late = Math.min(1, Math.max(0, (u - behind * 0.4) / (1 - behind * 0.4)));
      const from = held.width * (1.15 + 1.5 * behind) * force;
      const far = (v: number) => from * (1 - v ** 2.2) + held.width * 0.42;
      // Short streaks look like scraps of paper, so they only show once they have grown long.
      context.globalAlpha = 0.24 * Math.sin(late ** 2 * Math.PI) ** 1.2;
      ribbon(context, width, (k) => {
        const r = far(Math.max(0, late - 0.5 * (1 - k)));
        const way = angle + (r / from) * 1.9;
        return { x: held.x + Math.cos(way) * r, y: held.y + Math.sin(way) * r * 0.92 };
      });
    });
  }

  /** A short, clean burst of light right around the card. */
  private drawBurst(context: CanvasRenderingContext2D, { slot, force }: Show, t: number): void {
    const u = t / 0.55;
    if (u >= 1) return;
    const wide = slot.width * (3.4 + 2.6 * slowing(u)) * force;
    context.globalCompositeOperation = 'lighter';
    context.globalAlpha = (1 - u) ** 2.2;
    context.drawImage(this.gold, slot.x - wide / 2, slot.y - (wide * FLAT) / 2, wide, wide * FLAT);
  }

  /** The cloth itself swells where the wave passes: lit on the crest, dark in the trough behind it. */
  private drawRipples(context: CanvasRenderingContext2D, { slot, wave, table, force }: Show, t: number): void {
    context.save();
    onCloth(context, table);
    for (const [late, strength] of [[0, 1], [0.13, 0.5], [0.25, 0.24]] as const) {
      const u = (t - late) / wave.seconds;
      if (u <= 0 || u >= 1) continue;
      const radius = wave.radius(t - late);
      const width = slot.width * (0.5 + 0.7 * u);
      const alpha = Math.min(1, strength * force * (1 - u) ** 1.5);
      // The light comes from above, so the bright side sits a little higher than the dark one.
      hoop(context, { x: slot.x, y: slot.y + width * 0.16 }, radius - width * 0.62, width * 1.15, '0 8 10', alpha * 0.62);
      hoop(context, { x: slot.x, y: slot.y - width * 0.1 }, radius, width * 0.72, this.light.cloth, alpha * 0.4);
      hoop(context, { x: slot.x, y: slot.y - width * 0.12 }, radius + width * 0.05, width * 0.16, '255 250 232', alpha * 0.6);
    }
    context.restore();
  }

  /** The front of the wave passes over the cards as well, leaves the table and fades in the room. */
  private drawFront(context: CanvasRenderingContext2D, { slot, wave, force, gusts }: Show, t: number): void {
    const u = t / wave.seconds;
    const radius = wave.radius(t);
    const alpha = Math.min(1, force * (1 - u) ** 1.7);
    context.globalCompositeOperation = 'source-over';
    hoop(context, slot, radius - slot.width * 0.6, slot.width * (1 + 1.4 * u), '255 242 216', alpha * 0.26);
    hoop(context, slot, radius, slot.width * 0.2, '255 250 238', alpha * 0.72);
    // It blows harder in some directions than in others.
    const uneven = context.createConicGradient(u * 0.9, slot.x, slot.y);
    gusts.forEach((strength, i) => { uneven.addColorStop(i / gusts.length, `rgb(0 0 0 / ${strength})`); });
    uneven.addColorStop(1, `rgb(0 0 0 / ${gusts[0]})`);
    context.globalCompositeOperation = 'destination-in';
    context.fillStyle = uneven;
    context.fillRect(0, 0, this.mist.width / MIST, this.mist.height / MIST);
  }

  private drawStreaks(context: CanvasRenderingContext2D, { slot, wave, streaks }: Show, t: number): void {
    context.globalCompositeOperation = 'lighter';
    context.fillStyle = this.light.air;
    const u = t / wave.seconds;
    for (const { angle, behind, long, bend, width, light, rises } of streaks) {
      const lead = t - behind * 0.3;
      if (lead <= 0) continue;
      context.globalAlpha = light * Math.min(1, lead / 0.06) * (1 - u) ** 1.7;
      ribbon(context, width, (k) => {
        const r = slot.width * (0.6 + behind) + wave.radius(lead - long * (1 - k)) * (1 - behind * 0.35);
        const share = r / wave.reach;
        const way = angle + bend * share;
        return { x: slot.x + Math.cos(way) * r, y: slot.y + Math.sin(way) * r * FLAT - rises * share };
      });
    }
  }

  private drawPuffs(context: CanvasRenderingContext2D, { slot, wave, puffs }: Show, t: number): void {
    context.globalCompositeOperation = 'source-over';
    for (const { angle, behind, size, life, light } of puffs) {
      const u = t / life;
      if (u >= 1) continue;
      const r = slot.width * 0.5 + wave.radius(t) * (1 - behind);
      const wide = size * (0.6 + 1.3 * slowing(u));
      context.globalAlpha = light * Math.min(1, t / 0.08) * (1 - u) ** 1.6;
      context.drawImage(this.dust, slot.x + Math.cos(angle) * r - wide / 2, slot.y + Math.sin(angle) * r * FLAT - size * 0.35 * u - wide * 0.4, wide, wide * 0.8);
    }
  }

  /** The shadow of a card stays on the table while the card itself is up in the air. */
  private drawShadows(context: CanvasRenderingContext2D, { flights }: Show, t: number): void {
    context.globalCompositeOperation = 'source-over';
    for (const { at, width, turn, starts, seconds, height } of flights) {
      const { up } = flightAt((t - starts) / seconds);
      if (up <= 0) continue;
      const lifted = up * height;
      const size = (width / 100) * (1.02 + (lifted / width) * 0.22);
      context.save();
      context.translate(at.x + lifted * 0.16, at.y + lifted * 0.3);
      context.rotate((turn * Math.PI) / 180);
      context.scale(size, size);
      context.globalAlpha = Math.min(1, up * 5) * Math.max(0.36, 0.9 - (lifted / width) * 0.55);
      context.drawImage(this.shadow, -100, -120);
      context.restore();
    }
  }

  private drawMotes(context: CanvasRenderingContext2D, { motes }: Show, t: number): void {
    context.globalCompositeOperation = 'lighter';
    for (const { x, y, vx, vy, gravity, born, life, size, angle } of motes) {
      const age = t - born;
      if (age < 0 || age >= life) continue;
      const u = age / life;
      // The air slows them down quickly. After that they sway while they drift.
      const far = (1 - Math.exp(-2.4 * age)) / 2.4;
      const wide = size * 8;
      context.globalAlpha = Math.min(1, age * 9) * (1 - u) ** 1.2 * (0.72 + 0.28 * Math.sin(age * 15 + angle * 9));
      context.drawImage(
        this.gold,
        x + vx * far + Math.sin(age * 3.1 + angle * 5) * size * 5 * u - wide / 2,
        y + vy * far + (gravity * age * age) / 2 - wide / 2, wide, wide,
      );
    }
  }
}

/** Seconds until the figure of light has faded. */
const CREST = 1.5;
/** The share of its size at which the air is drawn. */
const MIST = 0.16;
/** Seconds before the blow in which the air is drawn in. */
const BREATH = 0.75;

function onCloth(context: CanvasRenderingContext2D, { x, y, rx, ry }: Layout['table']): void {
  context.beginPath();
  context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  context.clip();
}

/** A ring with soft edges that lies flat on the table. */
function hoop(context: CanvasRenderingContext2D, at: Point, radius: number, width: number, colour: string, alpha: number): void {
  const [inner, outer] = [Math.max(0, radius - width), radius + width];
  if (outer <= 0 || alpha <= 0.003) return;
  const soft = context.createRadialGradient(0, 0, inner, 0, 0, outer);
  const middle = Math.min(1, Math.max(0, (radius - inner) / (outer - inner)));
  for (const [away, share] of [[-1, 0], [-0.7, 0.13], [-0.35, 0.62], [0, 1], [0.35, 0.62], [0.7, 0.13], [1, 0]] as const) {
    const at = away < 0 ? middle * (1 + away) : middle + (1 - middle) * away;
    soft.addColorStop(at, `rgb(${colour} / ${alpha * share})`);
  }
  context.save();
  context.translate(at.x, at.y);
  context.scale(1, FLAT);
  context.globalAlpha = 1;
  context.fillStyle = soft;
  context.beginPath();
  context.arc(0, 0, outer, 0, Math.PI * 2);
  if (inner > 0) context.arc(0, 0, inner, 0, Math.PI * 2, true);
  context.fill();
  context.restore();
}

/** A curved streak that is widest near its tip and runs out into nothing at both ends. */
function ribbon(context: CanvasRenderingContext2D, width: number, along: (share: number) => Point): void {
  const parts = 10;
  const points = many(parts + 1, (i) => along(i / parts));
  const [first, last] = [points[0]!, points.at(-1)!];
  const long = Math.hypot(last.x - first.x, last.y - first.y);
  if (long < width * 2) return;
  const sides = points.map(({ x, y }, i) => {
    const [a, b] = [points[Math.max(0, i - 1)]!, points[Math.min(parts, i + 1)]!];
    const steps = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const half = (width / 2) * Math.sin((i / parts) ** 1.6 * Math.PI);
    return { x, y, side: { x: (-(b.y - a.y) / steps) * half, y: ((b.x - a.x) / steps) * half } };
  });
  context.beginPath();
  context.moveTo(first.x, first.y);
  for (const { x, y, side } of sides) context.lineTo(x + side.x, y + side.y);
  for (const { x, y, side } of sides.toReversed()) context.lineTo(x - side.x, y - side.y);
  context.fill();
}

function streaks({ force }: Blow, unit: number): Streak[] {
  const count = Math.round(44 * force);
  return many(count, (i) => ({
    angle: ((i + random(-0.45, 0.45)) / count) * Math.PI * 2,
    behind: Math.random() ** 1.3,
    long: random(0.1, 0.26),
    // All of them bend the same way, so the air seems to turn while it spreads.
    bend: random(1.7, 2.9),
    width: unit * random(7, 26),
    light: random(0.08, 0.26),
    rises: unit * random(0, 90),
  }));
}

function puffs({ slot, force }: Blow): Puff[] {
  return many(46 * force, () => ({
    angle: random(0, Math.PI * 2), behind: random(0.06, 0.72), size: slot.width * random(0.7, 1.9), life: random(0.7, 1.35), light: random(0.05, 0.17),
  }));
}

/** Gold dust that comes off the fourth card while it spins, faster while it turns faster. */
function spinDust({ held, impact }: Blow): Mote[] {
  const { width } = held;
  return many(90, () => {
    const side = Math.random() < 0.5 ? -1 : 1;
    return {
      x: held.x + side * width * random(0.05, 0.52),
      y: held.y + width * random(-0.68, 0.68),
      vx: side * width * random(0.1, 1.9),
      vy: -width * random(0, 0.8),
      gravity: width * random(0.3, 1.1),
      // Two draws added together: most of it flies off in the middle of the spin.
      born: 0.6 - impact + random(0, 0.42) + random(0, 0.42),
      life: random(0.7, 1.8),
      size: width * random(0.004, 0.011),
      angle: random(0, 6),
    };
  });
}

/** Gold that sprays up around the fourth card when it lands. */
function spray({ slot, force }: Blow): Mote[] {
  return many(46 * force, () => {
    const angle = random(0, Math.PI * 2);
    const speed = slot.width * random(1.4, 6.5);
    return {
      // Not in the very first frame, or it would all sit on top of the card.
      born: random(0.012, 0.035), life: random(0.5, 1.4), size: slot.width * random(0.01, 0.024), angle: random(0, 6),
      x: slot.x + Math.cos(angle) * slot.width * 0.45, y: slot.y + Math.sin(angle) * slot.width * 0.6,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed * FLAT - slot.width * random(0.4, 2.6), gravity: slot.width * 3.2,
    };
  });
}

/** Gold dust that the wind of the last card carries along, first fast, then drifting down. */
function sweptGold({ slot, force, waits }: Blow): Mote[] {
  return many(74 * force, () => {
    const angle = random(0, Math.PI * 2);
    const speed = slot.width * random(4, 26) * force;
    return {
      born: waits + random(0, 0.07), life: random(0.7, 2), size: slot.width * random(0.008, 0.021), angle: random(0, 6),
      x: slot.x + Math.cos(angle) * slot.width * 0.5, y: slot.y + Math.sin(angle) * slot.width * 0.65,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed * FLAT - slot.width * random(0, 5), gravity: slot.width * random(0.4, 2.2),
    };
  });
}
