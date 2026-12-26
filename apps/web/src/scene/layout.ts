import { SEAT_COUNT } from '@poker/protocol/options';

export interface Point {
  x: number;
  y: number;
}

/** Everything that belongs to one chair, in pixels. */
export interface Place {
  tag: Point;
  cards: Point & { width: number; turn: number };
  /** Where cards go when they are shown at the end. */
  shown: Point & { width: number };
  /** Where chips come from when they are bet, and where winnings go. */
  purse: Point;
  bet: Point;
  button: Point;
}

export interface Layout {
  width: number;
  height: number;
  portrait: boolean;
  /** Size factor for everything that is not text. */
  unit: number;
  table: { x: number; y: number; rx: number; ry: number; rail: number };
  places: Place[];
  board: (Point & { width: number })[];
  pot: Point;
  /** The rest of the cards. New ones come from here, and all of them go back here in the end. */
  deck: Point & { width: number; hidden: boolean };
  /** The panel along the bottom edge that holds your chips, your hand and the buttons. */
  console: { top: number; width: number };
  chip: number;
}

export const CARD_RATIO = 1.4;

/**
 * Position 0 is always you, at the bottom. The others follow clockwise, so the player who acts
 * after you sits on your left. Values are fractions of the table's radii.
 */
const WIDE: [number, number][] = [[0, 1], [-.98, .49], [-1.06, -.42], [-.59, -1.05], [0, -1.22], [.59, -1.05], [1.06, -.42], [.98, .49]];
const TALL: [number, number][] = [[0, 1], [-1, 0.74], [-1, 0.22], [-0.95, -0.58], [0, -1], [0.95, -0.58], [1, 0.22], [1, 0.74]];

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
export function createLayout(width: number, height: number): Layout {
  const portrait = width / height < 0.85;
  return portrait ? tall(width, height) : wide(width, height);
}

/** Height of the row of buttons along the bottom edge, before it grows with the table. */
const DOCK = 98;
/** How much the buttons grow along with the table. They never shrink below their normal size. */
const dockScale = (unit: number): number => clamp(unit, 1, 1.4);
/** Room for the round buttons on both sides of the panel. Narrow windows put them above it instead. */
const consoleWidth = (width: number, unit: number): number => {
  const scale = dockScale(unit);
  return width <= 1100 ? width - 24 * scale : Math.min(880 * scale, width - 296 * scale);
};

/**
 * Everything you need for a decision sits on one line down the middle: the board, the pot, your
 * cards and right below them the buttons. The table keeps clear of the space the buttons need.
 */
function wide(width: number, height: number): Layout {
  const unit = clamp(Math.min(width / 1440, height / 810), 0.5, 1.6);
  const rail = 43 * unit;
  const rx = Math.min(width * .375, height * .76);
  const ry = Math.min(height * .262, rx * .54);
  const table = { x: width / 2, y: height * .468, rx, ry, rail };
  const cardWidth = 88 * unit;
  const gap = 9 * unit;
  const boardY = table.y - 38 * unit;
  const potY = boardY + (cardWidth * CARD_RATIO) / 2 + 38 * unit;
  const plaque = height - DOCK * dockScale(unit) - 62 * unit;
  // A phone held sideways has less room than that, and the pot must never be under your cards.
  const mine = Math.min(110 * unit, (plaque + 26 * unit - potY) / CARD_RATIO);
  const mineY = plaque + 50 * unit - (mine * CARD_RATIO) / 2;
  // Your bet and the button lie on either side of your cards, but still on the felt.
  const besideMine = Math.min(mineY - 87 * unit, table.y + ry - 62 * unit);

  const places = WIDE.map(([fx, fy], at): Place => {
    const edge = { x: table.x + fx * rx, y: table.y + fy * ry };
    const side = Math.sign(-fx);
    if (at === 0) {
      return {
        tag: { x: table.x, y: plaque },
        cards: { x: table.x, y: mineY, width: mine, turn: 0 },
        shown: { x: table.x, y: mineY, width: mine },
        purse: { x: table.x, y: mineY },
        bet: { x: table.x + 156 * unit, y: besideMine },
        button: { x: table.x - 156 * unit, y: besideMine + 12 * unit },
      };
    }
    // Bets and the button stay outside the gap reserved for a revealed pair, even at showdown.
    const top = Math.abs(fx) < .7;
    const cards = top
      ? { x: edge.x, y: edge.y + 99 * unit }
      : { x: edge.x + side * (fy > 0 ? 145 : 130) * unit, y: edge.y + 4 * unit };
    const across = side || 1;
    const lower = fy > 0;
    return {
      tag: edge,
      cards: { ...cards, width: 38 * unit, turn: side * 4 },
      shown: { ...cards, y: cards.y + (top ? 11 : 0) * unit, width: 57 * unit },
      purse: { x: edge.x, y: edge.y + 24 * unit },
      bet: top
        // The number below the chips would touch the board in the two outer places.
        ? { x: edge.x + across * 88 * unit, y: cards.y - (side ? 22 : 4) * unit }
        : { x: cards.x + side * (lower ? 124 : 93) * unit, y: edge.y + (lower ? -57 : 64) * unit },
      button: top
        ? { x: edge.x - across * 82 * unit, y: cards.y - 15 * unit }
        : { x: cards.x + side * 15 * unit, y: cards.y - 76 * unit },
    };
  });

  return {
    width, height, portrait: false, unit, table, places,
    board: [0, 1, 2, 3, 4].map((i) => ({ x: table.x + (i - 2) * (cardWidth + gap), y: boardY, width: cardWidth })),
    pot: { x: table.x, y: potY },
    deck: { x: table.x - 280 * unit, y: boardY, width: 52 * unit, hidden: false },
    console: { top: plaque, width: consoleWidth(width, unit) },
    chip: 27 * unit,
  };
}

function tall(width: number, height: number): Layout {
  const unit = clamp(Math.min(width / 390, height / 780), 0.72, 1.7);
  const rail = 18 * unit;
  // The buttons are never smaller than a finger, no matter how small the table gets.
  const bottom = 192 + 88 * unit;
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
        tag: edge,
        cards: { x: table.x, y, width: 66 * unit, turn: 0 },
        shown: { x: table.x, y, width: 66 * unit },
        purse: { x: table.x, y },
        bet: { x: table.x, y: table.y + ry * 0.43 },
        button: { x: table.x - 86 * unit, y: y + 22 * unit },
      };
    }
    const topSeat = fx === 0;
    const figure = { x: clamp(edge.x + fx * 4 * unit, 42 * unit, width - 42 * unit), y: edge.y + (topSeat ? 2 : 0) * unit };
    // Between the board and your cards, two pairs have to fit on each side when they are shown.
    const besideBoard = Math.abs(fy - 0.22) < 0.01;
    const belowBoard = fy > 0;
    const cards = topSeat ? { x: edge.x, y: edge.y + 74 * unit } : { x: figure.x + side * 58 * unit, y: figure.y - 18 * unit };
    return {
      tag: { x: clamp(figure.x, 49 * unit, width - 49 * unit), y: figure.y + 8 * unit },
      cards: { ...cards, width: 24 * unit, turn: side * 4 },
      // The player at the top holds them up behind the name, where nothing else is in the way.
      shown: topSeat
        ? { x: edge.x, y: edge.y - 30 * unit, width: 38 * unit }
        : { x: cards.x + side * (belowBoard ? 20 : 8) * unit, y: figure.y + (besideBoard ? 1 : belowBoard ? -45 : -20) * unit, width: 38 * unit },
      purse: { x: figure.x, y: figure.y + 24 * unit },
      // Clear of the pot next to the board, and of your own cards further down.
      bet: topSeat ? { x: edge.x + 40 * unit, y: edge.y + 84 * unit }
        : besideBoard ? { x: figure.x + side * 66 * unit, y: figure.y + 30 * unit }
          : { x: figure.x + side * 92 * unit, y: figure.y + (belowBoard ? -40 : 12) * unit },
      button: topSeat ? { x: edge.x - 40 * unit, y: edge.y + 74 * unit } : besideBoard ? { x: figure.x + side * 26 * unit, y: figure.y - 47 * unit } : { x: figure.x + side * 64 * unit, y: figure.y - 51 * unit },
    };
  });

  return {
    width, height, portrait: true, unit, table, places,
    board: [0, 1, 2, 3, 4].map((i) => ({ x: table.x + (i - 2) * (cardWidth + gap), y: boardY, width: cardWidth })),
    pot: { x: table.x, y: boardY + (cardWidth * CARD_RATIO) / 2 + 17 * unit },
    // On short phones the cards of the player at the top leave no room for it.
    deck: { x: table.x, y: boardY - (cardWidth * CARD_RATIO) / 2 - 28 * unit, width: 24 * unit, hidden: ry < 162 * unit + cardWidth * 0.7 },
    console: { top: table.y + ry * 0.83 + 56 * unit, width },
    chip: 17 * unit,
  };
}

/** How far to the left (-1) or right (1) of you someone sits. */
export const sideOf = (seat: number, mySeat: number | null): number => Math.max(-1, Math.min(1, WIDE[relativeSeat(seat, mySeat)]![0]));

/** Seat number to position on screen, where 0 is you. */
export const relativeSeat = (seat: number, mySeat: number | null): number => (seat - (mySeat ?? 0) + SEAT_COUNT) % SEAT_COUNT;
