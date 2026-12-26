/** Display values shared with the browser, independent of server input validation. */
export const SEAT_COUNT = 8;
/** The order in which seats fill up, so that a table with few players is not lopsided. The host sits in seat 0. */
export const SEATING_ORDER = [0, 4, 2, 6, 1, 7, 3, 5] as const;
/** People who can watch a full table. They get the next free seat in the order they came. */
export const MAX_WAITING = 17;
export const STARTING_CHIPS = [1000, 2000, 5000, 10000] as const;
export const SMALL_BLINDS = [5, 10, 25, 50] as const;
/** With rising blinds, they go up after this many hands. */
export const HANDS_PER_BLIND = 5;
export const TURN_SECONDS = [15, 30, 60, 90] as const;
/** The places a table can stand in. */
export const VENUES = ['saloon', 'train', 'riverboat', 'lodge'] as const;

/** Moments a bot may comment on. In `steal` everyone folded, in `bluff` and `proof` it shows what it had then. */
export const MOMENTS = ['allIn', 'win', 'lose', 'watch', 'steal', 'bluff', 'proof'] as const;

export const REACTIONS = ['😂', '😮', '😎', '😭', '🤔', '👏', '🔥', 'Nice hand', 'Bluff?', 'So close'] as const;

const BLIND_STEPS = [5, 10, 15, 25, 40, 60, 100, 150, 250, 400, 600];

/** The small blind that comes after this one, about one and a half times as high and always a round number. */
export function nextBlind(small: number): number {
  for (let scale = 1; ; scale *= 100) {
    const next = BLIND_STEPS.find((step) => step * scale >= small * 1.4);
    if (next) return next * scale;
  }
}
