import type { TableView } from '@poker/protocol';
import { PACE } from '@poker/protocol/pace';
import { type Layout, type Point, relativeSeat } from './layout.ts';

const VALUES = [5000, 1000, 500, 100, 25, 5, 1] as const;
type Value = (typeof VALUES)[number];

const LOOKS: Record<Value, { top: string; side: string; spot: string }> = {
  5000: { top: '#1f94a0', side: '#125c66', spot: '#fff1d8' },
  1000: { top: '#ec9436', side: '#a85a18', spot: '#fff1d8' },
  500: { top: '#7a4cb8', side: '#472a75', spot: '#ffd9a0' },
  100: { top: '#1a2635', side: '#080f17', spot: '#eab364' },
  25: { top: '#278db0', side: '#0b3c5d', spot: '#fff1d8' },
  5: { top: '#cc2f4b', side: '#7e1830', spot: '#fff1d8' },
  1: { top: '#f7eedd', side: '#b9a78c', spot: '#a0688c' },
};

/** What a chip can be exchanged for. */
const CHANGE: Partial<Record<Value, [Value, number]>> = {
  5000: [1000, 5],
  1000: [500, 2],
  500: [100, 5],
  100: [25, 4],
  25: [5, 5],
};

/** Turns an amount into chips. Big chips are changed until the pile has a believable size. */
export function toChips(amount: number, atLeast: number): Value[] {
  const chips: Value[] = [];
  let rest = amount;
  for (const value of VALUES) {
    while (rest >= value && chips.length < 40) {
      chips.push(value);
      rest -= value;
    }
  }
  while (chips.length < atLeast) {
    const at = chips.findIndex((value) => CHANGE[value]);
    if (at < 0) break;
    const [smaller, count] = CHANGE[chips[at]!]!;
    if (chips.length + count > atLeast + 6) break;
    chips.splice(at, 1, ...new Array<Value>(count).fill(smaller));
    chips.sort((a, b) => b - a);
  }
  return chips;
}

const BET_CHIPS = 2;
const POT_CHIPS = 4;
const COLUMN = 5;

const columnsOf = (amount: number, atLeast: number): number => Math.ceil(toChips(amount, atLeast).length / COLUMN);

/** Where to write what a bet is worth: centred right below its pile. */
export function belowBet(amount: number, at: Point, chip: number): Point {
  const columns = columnsOf(amount, BET_CHIPS);
  return { x: at.x + (columns > 1 ? 0.53 * chip : 0), y: at.y + (columns > 2 ? 1.25 : 0.9) * chip };
}

interface Chip {
  value: Value;
  pile: string;
  now: Point;
  from: Point;
  to: Point;
  /** Height in the pile, which decides what is drawn on top. */
  level: number;
  time: number;
  delay: number;
  duration: number;
  arc: number;
  leaving: boolean;
}

interface Pile {
  key: string;
  chips: Value[];
  at: Point;
}

export type ChipSound = (kind: 'bet' | 'raise' | 'allIn' | 'collect' | 'win', delay: number, from: number) => void;

/** Offsets of the columns in a pile, in chip widths. The ones further back are filled first. */
const COLUMNS = [[0, 0], [1.06, 0.06], [0.52, 0.5], [-0.54, 0.46], [-1.06, 0.02], [1.58, 0.54]] as const;
const SQUASH = 0.58;
const THICKNESS = 0.2;

/**
 * Draws every chip on one canvas. Chips travel between piles instead of appearing and vanishing,
 * and nothing is redrawn while they lie still.
 */
export class ChipTable {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private sprites = new Map<Value, HTMLCanvasElement>();
  private spriteKey = '';
  private chips: Chip[] = [];
  private amounts = new Map<string, number>();
  private layout: Layout | null = null;
  private frame = 0;
  private last = 0;
  private ratio = 1;
  /** Something hit the table. Chips leave the felt and settle again. */
  private hit: { at: Point; time: number; height: number; trembles: number } | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d')!;
  }

  sync(view: TableView, layout: Layout, sound: ChipSound, instant: boolean): void {
    const relayout = this.layout !== layout;
    this.layout = layout;
    if (relayout) this.resize(layout);

    const { hand, you } = view;
    const paid = hand?.result != null;
    const next = new Map<string, number>();
    const piles: Pile[] = [];
    const pile = (key: string, amount: number, at: Point, atLeast: number) => {
      next.set(key, amount);
      piles.push({ key, chips: toChips(amount, atLeast), at });
    };
    for (const seat of view.seats) {
      const place = seat && layout.places[relativeSeat(seat.seat, you.seat)];
      if (!place) continue;
      pile(`bet-${seat.seat}`, paid ? 0 : (seat.hand?.bet ?? 0), place.bet, BET_CHIPS);
    }
    const collected = paid ? 0 : (hand?.collected ?? 0);
    // The pile grows to the left, so it never runs into the number beside it.
    const reach = Math.max(0, ...COLUMNS.slice(0, columnsOf(collected, POT_CHIPS)).map(([column]) => column));
    pile('pot', collected, { x: layout.pot.x - layout.chip * (1.7 + reach), y: layout.pot.y + layout.chip * 0.1 }, POT_CHIPS);

    const same = !relayout && next.size === this.amounts.size && [...next].every(([key, amount]) => this.amounts.get(key) === amount);
    if (same) return;
    const before = this.amounts;
    this.amounts = next;

    // Show the winning hand first, then push the chips.
    const wait = !paid ? 0 : hand.result?.shown.length ? PACE.payWinner : 0.6;
    if (!instant && !relayout) this.playSounds(view, before, next, paid, wait, sound);

    // Only chips that are at stake lie on the table. What someone owns is written on their tag.
    const winners = paid ? hand.result!.payouts.flatMap((p) => layout.places[relativeSeat(p.seat, you.seat)]?.purse ?? []) : [];

    const spare: Chip[] = [];
    const kept: Chip[] = [];
    const slots: { pile: Pile; index: number; value: Value }[] = [];
    for (const entry of piles) {
      const own = this.chips.filter((chip) => chip.pile === entry.key && !chip.leaving);
      entry.chips.forEach((value, index) => {
        const at = own.findIndex((chip) => chip.value === value);
        const chip = at < 0 ? undefined : own.splice(at, 1)[0];
        if (!chip) {
          slots.push({ pile: entry, index, value });
          return;
        }
        kept.push(chip);
        this.send(chip, entry, index, instant || relayout ? 0 : 0.35, 0, 0);
      });
      spare.push(...own);
    }
    const known = new Set(piles.map((p) => p.key));
    spare.push(...this.chips.filter((chip) => !known.has(chip.pile) && !chip.leaving));

    slots.forEach(({ pile: target, index, value }, n) => {
      const match = Math.max(0, spare.findIndex((chip) => chip.value === value));
      const chip = spare.splice(match, 1)[0] ?? this.spawn(value, this.sourceOf(target, view, layout));
      chip.value = value;
      chip.pile = target.key;
      kept.push(chip);
      const now = instant || relayout;
      this.send(chip, target, index, now ? 0 : PACE.chips, now ? 0 : wait + Math.min(n * 0.022, 0.4), 24 * layout.unit);
    });
    const vanishing = instant || relayout ? [] : spare;
    vanishing.forEach((chip, n) => {
      const winner = winners[n % winners.length];
      Object.assign(chip, {
        leaving: true, time: 0, from: { ...chip.now }, to: { ...(winner ?? chip.now) },
        delay: wait + (winner ? Math.min(n * 0.03, 0.5) : 0), duration: winner ? PACE.chips : 0.2, arc: winner ? 24 * layout.unit : 0,
      });
    });
    this.chips = [...kept, ...vanishing, ...this.chips.filter((chip) => chip.leaving && !vanishing.includes(chip))];
    this.wake();
  }

  /** A board card is on its way down and will make every chip jump. Heights are in chip widths, times in seconds. */
  jolt(at: Point, { impact, height, trembles = impact }: { impact: number; height: number; trembles?: number }): void {
    const now = performance.now();
    this.hit = { at, time: now + impact * 1000, height, trembles: now + trembles * 1000 };
    this.wake();
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
  }

  private playSounds(view: TableView, before: Map<string, number>, next: Map<string, number>, paid: boolean, wait: number, sound: ChipSound): void {
    const bets = [...before].filter(([key]) => key.startsWith('bet'));
    const seatOf = (seat: number): number => (this.layout?.places[relativeSeat(seat, view.you.seat)]?.bet.x ?? 0) / (this.layout?.width ?? 1);
    if (paid && (before.get('pot') || bets.some(([, amount]) => amount > 0))) sound('win', wait, seatOf(view.hand!.result!.payouts[0]!.seat));
    else if ((next.get('pot') ?? 0) > (before.get('pot') ?? 0)) sound('collect', 0, 0.5);
    const highest = Math.max(0, ...bets.map(([, amount]) => amount));
    const grown = [...next].filter(([key, amount]) => key.startsWith('bet') && amount > (before.get(key) ?? 0));
    for (const [key, amount] of grown.slice(0, 2)) {
      const seat = Number(key.split('-')[1]);
      const allIn = view.seats[seat]?.hand?.allIn === true;
      sound(allIn ? 'allIn' : amount > highest && highest > 0 ? 'raise' : 'bet', 0, seatOf(seat));
    }
  }

  /** New chips for a bet come from the player who made it. */
  private sourceOf(pile: Pile, view: TableView, layout: Layout): Point {
    const [kind, seat] = pile.key.split('-');
    if (kind !== 'bet') return pile.at;
    return layout.places[relativeSeat(Number(seat), view.you.seat)]?.purse ?? pile.at;
  }

  private spawn(value: Value, at: Point): Chip {
    return { value, pile: '', now: { ...at }, from: { ...at }, to: { ...at }, level: 0, time: 0, delay: 0, duration: 0, arc: 0, leaving: false };
  }

  private send(chip: Chip, pile: Pile, index: number, duration: number, delay: number, arc: number): void {
    const size = this.layout?.chip ?? 20;
    const [column, row] = COLUMNS[Math.floor(index / COLUMN) % COLUMNS.length] as readonly [number, number];
    chip.level = index % COLUMN;
    // Nobody stacks chips perfectly straight.
    const wobble = Math.sin(index * 12.9898 + pile.at.x) * size * 0.045;
    const to = { x: pile.at.x + column * size + wobble, y: pile.at.y + row * size * 0.72 - chip.level * size * THICKNESS };
    if (Math.hypot(to.x - chip.to.x, to.y - chip.to.y) < 0.5 && chip.duration > 0) return;
    Object.assign(chip, { from: { ...chip.now }, to, time: 0, duration, delay, arc });
  }

  private resize(layout: Layout): void {
    this.ratio = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(layout.width * this.ratio);
    this.canvas.height = Math.round(layout.height * this.ratio);
    const key = `${layout.chip}-${this.ratio}`;
    if (key === this.spriteKey) return;
    this.spriteKey = key;
    this.sprites = new Map(VALUES.map((value) => [value, drawSprite(value, layout.chip * this.ratio)]));
  }

  private wake(): void {
    cancelAnimationFrame(this.frame);
    this.last = performance.now();
    const step = (time: number) => {
      const moving = this.draw(Math.min(0.05, (time - this.last) / 1000));
      this.last = time;
      if (moving) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  /** How far a chip is off the felt after a hit: one jump and a small bounce, higher up in the pile. */
  private bounce(chip: Chip, size: number): number {
    if (!this.hit) return 0;
    const { at, time, height, trembles } = this.hit;
    const now = performance.now();
    const distance = Math.hypot(chip.to.x - at.x, chip.to.y - at.y) / size;
    const t = (now - time) / 1000 - distance * 0.0025;
    if (t <= 0) {
      if (now < trembles) return 0;
      const fear = ((now - trembles) / (time - trembles)) ** 1.7;
      return Math.abs(Math.sin(now * 0.055 + chip.level * 1.9 + chip.to.x)) * fear * size * 0.05 * (1 + chip.level);
    }
    const top = height * size * (0.55 + chip.level * 0.22) * Math.max(0.35, 1 - distance / 32);
    // What is thrown higher stays up longer.
    const first = 0.16 + 0.1 * Math.sqrt(height) + chip.level * 0.018;
    const second = first * 0.55;
    const arc = (u: number) => 4 * u * (1 - u);
    if (t < first) return top * arc(t / first);
    return t < first + second ? top * 0.22 * arc((t - first) / second) : 0;
  }

  private draw(delta: number): boolean {
    if (this.hit && performance.now() > this.hit.time + 1100) this.hit = null;
    let moving = this.hit !== null;
    this.chips = this.chips.filter((chip) => {
      chip.time += delta;
      const t = chip.duration <= 0 ? 1 : Math.min(1, Math.max(0, (chip.time - chip.delay) / chip.duration));
      if (t < 1) moving = true;
      // Chips are heavy: they take a moment to get going and come to rest slowly.
      const eased = (1 - (1 - t) ** 3) * 0.55 + t * t * (3 - 2 * t) * 0.45;
      chip.now.x = chip.from.x + (chip.to.x - chip.from.x) * eased;
      chip.now.y = chip.from.y + (chip.to.y - chip.from.y) * eased - Math.sin(Math.PI * eased) * chip.arc;
      return !(chip.leaving && t >= 1);
    });

    const { context, ratio } = this;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const flying = (chip: Chip): number => (chip.arc > 0 && chip.time > chip.delay && chip.time < chip.delay + chip.duration ? 1 : 0);
    const size = this.layout?.chip ?? 20;
    const base = (chip: Chip): number => chip.to.y + chip.level * size * THICKNESS;
    const sorted = [...this.chips].sort((a, b) => flying(a) - flying(b) || base(a) - base(b) || a.to.x - b.to.x || a.level - b.level);
    for (const chip of sorted) {
      const sprite = this.sprites.get(chip.value);
      if (sprite) context.drawImage(sprite, Math.round(chip.now.x * ratio - sprite.width / 2), Math.round((chip.now.y - this.bounce(chip, size)) * ratio - sprite.height / 2));
    }
    return moving;
  }
}

/** One chip seen from the player's seat: a flat ellipse with a visible edge. */
function drawSprite(value: Value, size: number): HTMLCanvasElement {
  const { top, side, spot } = LOOKS[value];
  const rx = size / 2;
  const ry = rx * SQUASH;
  const thick = size * THICKNESS;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(size + size * 0.5);
  canvas.height = Math.ceil(ry * 2 + thick + size * 0.6);
  const ctx = canvas.getContext('2d')!;
  ctx.translate(canvas.width / 2, canvas.height / 2);

  // Soft contact shadow.
  const shade = ctx.createRadialGradient(0, 0, rx * 0.5, 0, 0, rx * 1.3);
  shade.addColorStop(0, 'rgba(8, 4, 20, .34)');
  shade.addColorStop(1, 'rgba(8, 4, 20, 0)');
  ctx.save();
  ctx.translate(size * 0.05, thick * 1.1);
  ctx.scale(1, SQUASH);
  ctx.fillStyle = shade;
  ctx.fillRect(-rx * 1.4, -rx * 1.4, rx * 2.8, rx * 2.8);
  ctx.restore();

  const ring = (y: number) => {
    ctx.beginPath();
    ctx.ellipse(0, y, rx, ry, 0, 0, Math.PI * 2);
  };
  ctx.fillStyle = side;
  ring(thick / 2);
  ctx.fill();
  ctx.fillRect(-rx, -thick / 2, size, thick);
  // Light spots on the edge that faces the player.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, thick / 2, rx, ry, 0, 0, Math.PI);
  ctx.lineTo(-rx, -thick / 2);
  ctx.ellipse(0, -thick / 2, rx, ry, 0, Math.PI, 0, true);
  ctx.clip();
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = spot;
  for (const [from, to] of [[0.36, 0.76], [1.37, 1.77], [2.38, 2.78]] as const) {
    ctx.beginPath();
    ctx.moveTo(Math.cos(from) * rx, -size);
    ctx.lineTo(Math.cos(to) * rx, -size);
    ctx.lineTo(Math.cos(to) * rx, size);
    ctx.lineTo(Math.cos(from) * rx, size);
    ctx.fill();
  }
  ctx.restore();

  ctx.fillStyle = top;
  ring(-thick / 2);
  ctx.fill();
  ctx.save();
  ctx.translate(0, -thick / 2);
  ctx.scale(1, SQUASH);
  ctx.fillStyle = spot;
  for (let i = 0; i < 6; i++) {
    const middle = (i / 6) * Math.PI * 2 + 0.56;
    ctx.beginPath();
    ctx.arc(0, 0, rx, middle - 0.2, middle + 0.2);
    ctx.arc(0, 0, rx * 0.72, middle + 0.2, middle - 0.2, true);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255, 250, 238, .92)';
  ctx.beginPath();
  ctx.arc(0, 0, rx * 0.56, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = top;
  ctx.beginPath();
  ctx.arc(0, 0, rx * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255, 240, 215, .4)';
  ctx.lineWidth = Math.max(1, size * 0.04);
  ctx.beginPath();
  ctx.ellipse(0, -thick / 2, rx - ctx.lineWidth / 2, ry - ctx.lineWidth / 2, 0, Math.PI * 1.05, Math.PI * 1.75);
  ctx.stroke();
  return canvas;
}
