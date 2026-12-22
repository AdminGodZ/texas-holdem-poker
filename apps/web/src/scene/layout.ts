import { SEAT_COUNT } from '@poker/protocol';

export interface Point {
  x: number;
  y: number;
}

/** Everything that belongs to one chair, in pixels. */
export interface Place {
  /** Middle of the figure's lower edge. */
  figure: Point;
  tag: Point;
  cards: Point & { width: number; turn: number };
  /** Where cards go when they are shown at the end. */
  shown: Point & { width: number };
  stack: Point;
  bet: Point;
  button: Point;
  /** Which way to the middle of the table: 1 is right, -1 is left. */
  side: number;
}

export interface Layout {
  width: number;
  height: number;
  portrait: boolean;
  /** Size factor for everything that is not text. */
  unit: number;
  table: { x: number; y: number; rx: number; ry: number; rail: number };
  figure: { width: number; height: number };
  places: Place[];
  board: (Point & { width: number })[];
  pot: Point;
  deck: Point;
  muck: Point;
  chip: number;
  /** On narrow screens only bets are drawn as chips. Everyone's stack is written on their tag anyway. */
  showStacks: boolean;
}

export const CARD_RATIO = 1.4;

/**
 * Position 0 is always you, at the bottom. The others follow clockwise, so the player who acts
 * after you sits on your left. Values are fractions of the table's radii.
 */
const WIDE: [number, number][] = [[0, 1], [-0.95, 0.6], [-1.03, -0.24], [-0.58, -0.86], [0, -1.02], [0.58, -0.86], [1.03, -0.24], [0.95, 0.6]];
const TALL: [number, number][] = [[0, 1], [-1, 0.7], [-1, 0.12], [-0.95, -0.46], [0, -1], [0.95, -0.46], [1, 0.12], [1, 0.7]];

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
const toward = (from: Point, to: Point, distance: number): Point => {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: from.x + ((to.x - from.x) / length) * distance, y: from.y + ((to.y - from.y) / length) * distance };
};

export function createLayout(width: number, height: number): Layout {
  const portrait = width / height < 0.85;
  return portrait ? tall(width, height) : wide(width, height);
}

function wide(width: number, height: number): Layout {
  const unit = clamp(Math.min(width / 1440, height / 810), 0.5, 1.6);
  const rail = 30 * unit;
  const rx = Math.min(width * 0.395, height * 0.78);
  const ry = Math.min(height * 0.285, rx * 0.52);
  const table = { x: width / 2, y: height * 0.55, rx, ry, rail };
  const middle: Point = { x: table.x, y: table.y };
  const cardWidth = 80 * unit;
  const gap = 9 * unit;
  const boardY = table.y - 48 * unit;

  const places = WIDE.map(([fx, fy], at): Place => {
    const edge = { x: table.x + fx * rx, y: table.y + fy * ry };
    const side = Math.sign(-fx);
    if (at === 0) {
      return {
        figure: edge,
        tag: edge,
        cards: { x: table.x, y: table.y + ry * 0.87, width: 104 * unit, turn: 0 },
        shown: { x: table.x, y: table.y + ry * 0.87, width: 104 * unit },
        stack: { x: table.x + 172 * unit, y: table.y + ry * 0.76 },
        bet: { x: table.x, y: table.y + 112 * unit },
        button: { x: table.x - 142 * unit, y: table.y + ry * 0.79 },
        side: 1,
      };
    }
    // Figures stand behind the rail. Their tag covers the place where they meet it.
    const figure = { x: edge.x + fx * rail * 0.9, y: edge.y + (fy < 0 ? -4 : 10) * unit };
    const inner = toward(edge, { x: middle.x, y: table.y + fy * ry * 0.3 }, 92 * unit);
    const top = Math.abs(fx) < 0.7;
    const cards = top ? { x: edge.x, y: edge.y + 68 * unit } : { x: edge.x + side * 104 * unit, y: edge.y + (fy > 0 ? -14 : 12) * unit };
    return {
      figure,
      tag: { x: figure.x, y: figure.y + 8 * unit },
      cards: { ...cards, width: 42 * unit, turn: side * 4 },
      // Tags grow by a line at the end of a hand, so cards below them move down a little.
      shown: { x: cards.x + side * 8 * unit, y: cards.y + (top ? 32 : 4) * unit, width: 58 * unit },
      stack: top ? { x: edge.x + (fx < 0 ? -1 : 1) * 74 * unit, y: edge.y + 84 * unit } : fy > 0 ? { x: edge.x + side * 78 * unit, y: edge.y + 40 * unit } : { x: edge.x + side * 98 * unit, y: edge.y + 62 * unit },
      bet: top ? { x: edge.x + (side || -1) * 78 * unit, y: edge.y + 92 * unit } : { x: inner.x + side * 92 * unit, y: inner.y + (fy > 0 ? 8 : 24) * unit },
      button: top ? { x: edge.x + (fx <= 0 ? 1 : -1) * 62 * unit, y: edge.y + 46 * unit } : { x: edge.x + side * 52 * unit, y: edge.y + (fy > 0 ? -44 : -34) * unit },
      side: side || 1,
    };
  });

  return {
    width, height, portrait: false, unit, table, places,
    figure: { width: 124 * unit, height: 144 * unit },
    board: [0, 1, 2, 3, 4].map((i) => ({ x: table.x + (i - 2) * (cardWidth + gap), y: boardY, width: cardWidth })),
    pot: { x: table.x, y: boardY + (cardWidth * CARD_RATIO) / 2 + 42 * unit },
    deck: { x: table.x - 3.6 * (cardWidth + gap) * 0.86, y: boardY - 8 * unit },
    muck: { x: table.x - 3.6 * (cardWidth + gap) * 0.86, y: boardY + 30 * unit },
    chip: 27 * unit,
    showStacks: true,
  };
}

function tall(width: number, height: number): Layout {
  const unit = clamp(Math.min(width / 390, height / 780), 0.72, 1.7);
  const rail = 15 * unit;
  const bottom = 240 * unit;
  const top = 128 * unit;
  const rx = width / 2 - 34 * unit;
  const ry = Math.max(150 * unit, (height - bottom - top) / 2);
  const table = { x: width / 2, y: top + ry, rx, ry, rail };
  const cardWidth = Math.min(46 * unit, (width - 150 * unit) / 5);
  const gap = 4 * unit;
  const boardY = table.y - 24 * unit;

  const places = TALL.map(([fx, fy], at): Place => {
    const edge = { x: table.x + fx * rx, y: table.y + fy * ry };
    const side = Math.sign(-fx);
    if (at === 0) {
      const y = table.y + ry * 0.83;
      return {
        figure: edge,
        tag: edge,
        cards: { x: table.x, y, width: 66 * unit, turn: 0 },
        shown: { x: table.x, y, width: 66 * unit },
        stack: { x: table.x + 92 * unit, y: y + 18 * unit },
        bet: { x: table.x, y: table.y + ry * 0.43 },
        button: { x: table.x - 86 * unit, y: y + 22 * unit },
        side: 1,
      };
    }
    const topSeat = fx === 0;
    const figure = { x: clamp(edge.x + fx * 4 * unit, 42 * unit, width - 42 * unit), y: edge.y + (topSeat ? 2 : 0) * unit };
    // The board reaches out to the middle seats, so their cards are shown just below it.
    const besideBoard = Math.abs(fy - 0.12) < 0.01;
    const cards = topSeat ? { x: edge.x, y: edge.y + 74 * unit } : { x: figure.x + side * 58 * unit, y: figure.y - 18 * unit };
    return {
      figure,
      tag: { x: clamp(figure.x, 49 * unit, width - 49 * unit), y: figure.y + 8 * unit },
      cards: { ...cards, width: 24 * unit, turn: side * 4 },
      shown: { x: cards.x + side * 8 * unit, y: besideBoard ? figure.y + 34 * unit : cards.y - 2 * unit, width: 38 * unit },
      stack: topSeat ? { x: edge.x + 58 * unit, y: edge.y + 36 * unit } : { x: figure.x + side * 58 * unit, y: figure.y + 14 * unit },
      bet: topSeat ? { x: edge.x + 40 * unit, y: edge.y + 84 * unit } : { x: figure.x + side * 92 * unit, y: figure.y + 12 * unit },
      button: topSeat ? { x: edge.x - 40 * unit, y: edge.y + 74 * unit } : { x: figure.x + side * 52 * unit, y: figure.y - 48 * unit },
      side: side || 1,
    };
  });

  return {
    width, height, portrait: true, unit, table, places,
    figure: { width: 70 * unit, height: 80 * unit },
    board: [0, 1, 2, 3, 4].map((i) => ({ x: table.x + (i - 2) * (cardWidth + gap), y: boardY, width: cardWidth })),
    pot: { x: table.x, y: boardY + (cardWidth * CARD_RATIO) / 2 + 17 * unit },
    deck: { x: table.x - 40 * unit, y: table.y - ry * 0.5 },
    muck: { x: table.x + 40 * unit, y: table.y - ry * 0.5 },
    chip: 17 * unit,
    showStacks: false,
  };
}

/** Seat number to position on screen, where 0 is you. */
export const relativeSeat = (seat: number, mySeat: number | null): number => (seat - (mySeat ?? 0) + SEAT_COUNT) % SEAT_COUNT;
