/** Display values shared with the browser, independent of server input validation. */
export const SEAT_COUNT = 8;
/** The order in which seats fill up, so that a table with few players is not lopsided. The host sits in seat 0. */
export const SEATING_ORDER = [0, 4, 2, 6, 1, 7, 3, 5] as const;
/** People who can watch a full table. They get the next free seat in the order they came. */
export const MAX_WAITING = 17;
export const STARTING_CHIPS = [1000, 2000, 5000, 10000] as const;
export const SMALL_BLINDS = [5, 10, 25, 50] as const;
export const TURN_SECONDS = [15, 30, 60, 90] as const;
/** The places a table can stand in. */
export const VENUES = ['saloon', 'train', 'riverboat', 'lodge'] as const;

export const REACTIONS = ['😂', '😮', '😎', '😭', '🤔', '👏', '🔥', 'Nice hand', 'Bluff?', 'So close'] as const;
