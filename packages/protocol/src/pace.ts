/**
 * The rhythm of the table, in seconds. The browser moves cards and chips by these numbers and the
 * server waits until they have arrived, so both always agree on how long something takes.
 */
export const PACE = {
  /** The dealer sweeps up the old cards before dealing new ones. */
  gather: 1.3,
  /** The first hand waits for the camera and the shuffle instead. */
  shuffle: 2.9,
  /** A card on its way across the table. */
  glide: 0.7,
  /** A card turned over in place. */
  flip: 0.6,
  /** Between two of the first three board cards, both when they are dealt and when they are turned over. */
  flopGap: 0.24,
  /** From the first board card leaving the deck until it is turned over. */
  flopTurn: 0.95,
  /**
   * From the fourth board card leaving the deck until it snaps onto the felt. It spins in a beam of light
   * on the way. The recordings of this lift and the two below are cut to exactly these lengths.
   */
  turn: 1.9,
  /** From the last board card being snatched off the deck until it is smashed onto the table. */
  river: 2.4,
  riverAllIn: 3.4,
  /** Chips on their way. */
  chips: 0.75,
  /** Between two players turning over their cards at the end. */
  showGap: 0.24,
  /** Everyone looks at the cards before the winner is called, and the chips are pushed after that. */
  callWinner: 1.5,
  payWinner: 1.9,
} as const;

/**
 * With everyone all in there is nothing left to decide, so the last cards follow each other in one movement. This is
 * how long it takes from the cards of a street leaving the deck until the next one does: they come to rest, everyone's
 * chances move, and on it goes.
 */
export const RUNOUT = {
  flop: PACE.flopTurn + 2 * PACE.flopGap + PACE.flip + 0.45,
  turn: PACE.turn + 0.8,
} as const;

/** From the start of a hand until the first card leaves the deck. */
export const dealStart = (firstHand: boolean): number => (firstHand ? PACE.shuffle : PACE.gather);

/** Between two cards leaving the deck. A small table is dealt more slowly, so nobody has to wait long at a full one. */
export const dealGap = (players: number): number => Math.min(0.22, Math.max(0.14, 1.1 / players));

/** From the start of a hand until the last card lies on the table. Only then does anyone turn over theirs. */
export const dealt = (players: number, firstHand: boolean): number =>
  dealStart(firstHand) + (players * 2 - 1) * dealGap(players) + PACE.glide;
