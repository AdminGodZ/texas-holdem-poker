import type { Venue } from '@poker/protocol';
import { SUIT_PATHS } from './suits.ts';

/** Figures that stand upright in a box of 100. All parts turn the same way round, so none cuts a hole into another. */

type Corner = [x: number, y: number];

const shape = (corners: Corner[]): string => `M${corners.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;

/** Draws the same corners again and again, turned around the middle of the box. */
const around = (count: number, corners: Corner[]): string => Array.from({ length: count }, (_, i) => {
  const turn = (i / count) * Math.PI * 2;
  return shape(corners.map(([x, y]) => [50 + x * Math.cos(turn) - y * Math.sin(turn), 50 + x * Math.sin(turn) + y * Math.cos(turn)]));
}).join('');

const disc = (r: number): string => `M50 ${50 - r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 1 1 0 ${-2 * r}Z`;
/** The same circle the other way round, which cuts it out. */
const hole = (r: number): string => `M50 ${50 - r}a${r} ${r} 0 1 0 0 ${2 * r}a${r} ${r} 0 1 0 0 ${-2 * r}Z`;

/** The driving wheel of a locomotive. */
const WHEEL = `${disc(47)}${hole(39)}${disc(12)}${around(10, [[-2.2, -41], [2.2, -41], [3.4, -8], [-3.4, -8]])}`;

/** A lily, as on the ironwork along the lower Mississippi. */
const LILY = [
  'M50 3C60 18 66 30 64 43C62 52 57 57 55 63L45 63C43 57 38 52 36 43C34 30 40 18 50 3Z',
  'M58 63C59 47 67 34 80 32C94 30 100 43 93 52C88 58 79 56 78 49C77 45 80 43 81 41C74 42 69 52 67 63Z',
  'M42 63L33 63C31 52 26 42 19 41C20 43 23 45 22 49C21 56 12 58 7 52C0 43 6 30 20 32C33 34 41 47 42 63Z',
  'M30 65L70 65C73 65 73 72 70 72L30 72C27 72 27 65 30 65Z',
  'M45 74L55 74C56 82 60 88 50 98C40 88 44 82 45 74Z',
  'M58 74L67 74C67 81 72 84 78 81C76 92 61 92 58 74Z',
  'M33 74L42 74C39 92 24 92 22 81C28 84 33 81 33 74Z',
].join('');

const FLAKE = [
  disc(7),
  around(6, [[-2.6, -47], [2.6, -47], [2.6, 0], [-2.6, 0]]),
  ...[[17, 13], [29, 14], [39, 8]].flatMap(([from, long]) => [1, -1].map((side) => {
    const twig: Corner[] = [[0, -from!], [0, -from! - 5], [side * long! * 0.87, -from! - 5 - long! * 0.5], [side * long! * 0.87, -from! - long! * 0.5]];
    return around(6, side < 0 ? twig.toReversed() : twig);
  })),
].join('');

/** Each place has a figure of its own. It is sewn into the cloth and printed on the backs of the cards. */
export const EMBLEMS: Record<Venue, string> = { saloon: SUIT_PATHS.spades, train: WHEEL, riverboat: LILY, lodge: FLAKE };
