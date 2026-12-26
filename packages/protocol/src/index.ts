import { type ActionLabel, BOT_LEVELS, type BotLevel, type Card, type HandResult, type LegalActions, type Street, type Temper } from '@poker/engine';
import { z } from 'zod';
import { type Back, BOT_NAMES, type Cloth, type Feat, type Kind, KINDS, type Look, type Mask, wayTo } from './collection.ts';
import { problems } from './messages.ts';
import { type MOMENTS, REACTIONS, SEAT_COUNT, SMALL_BLINDS, STARTING_CHIPS, TURN_SECONDS, VENUES } from './options.ts';

export * from './collection.ts';
export * from './options.ts';
export type Reaction = (typeof REACTIONS)[number];
export type Venue = (typeof VENUES)[number];

/** Something a bot says. The words are up to each browser, `pick` is a random number that chooses one of several. */
export interface Quip {
  temper: Temper;
  moment: (typeof MOMENTS)[number];
  pick: number;
}

// ---------------------------------------------------------------------------
// Accounts, sent over HTTP
// ---------------------------------------------------------------------------

export const usernameSchema = z
  .string()
  .trim()
  .min(3, problems.shortName)
  .max(16, problems.longName)
  .regex(/^[A-Za-z0-9_-]+$/, problems.invalidName);

export const passwordSchema = z
  .string()
  .min(8, problems.shortPassword)
  .max(128, problems.longPassword);

export const registerSchema = z.object({ username: usernameSchema, password: passwordSchema });
/** Looser than registration, so sign-in never hints at which part of the input was wrong. */
export const loginSchema = z.object({ username: z.string().trim().min(1).max(64), password: z.string().min(1).max(128) });
export const changePasswordSchema = z.object({ current: z.string().min(1).max(128), next: passwordSchema });

export interface PlayerStats {
  handsPlayed: number;
  handsWon: number;
  biggestPot: number;
  netChips: number;
}

export interface Account {
  username: string;
  createdAt: string;
  stats: PlayerStats;
  gold: number;
  /** What was bought, by `keyOf`. */
  owned: string[];
  feats: Feat[];
  look: Look;
}

/** One thing out of the collection, to buy it or to put it on. */
export const pickSchema = z
  .object({ kind: z.enum(KINDS as [Kind, ...Kind[]]), item: z.string().max(40) })
  .refine(({ kind, item }) => wayTo(kind, item) !== null, problems.invalidInput);
export type CollectionPick = z.infer<typeof pickSchema>;

/** What a hand was worth apart from chips, sent only to the person who earned it. */
export interface Earned {
  /** Everything together, also what comes with the feats. */
  gold: number;
  /** All the gold they have now. */
  total: number;
  /** Only those they had not done before. */
  feats: Feat[];
}

// ---------------------------------------------------------------------------
// Table messages, sent over the socket
// ---------------------------------------------------------------------------

const oneOf = <const T extends readonly [number, ...number[]]>(values: T) => z.literal([...values] as T[number][]);

export const createTableSchema = z.object({
  bots: z.array(z.enum(BOT_LEVELS)).max(SEAT_COUNT - 1),
  /** Who they are, in the same order. Without a name, the server picks somebody. */
  names: z.array(z.enum(BOT_NAMES)).max(SEAT_COUNT - 1).optional(),
  startingChips: oneOf(STARTING_CHIPS),
  smallBlind: oneOf(SMALL_BLINDS),
  turnSeconds: oneOf(TURN_SECONDS),
  /** The blinds go up every few hands, so a game gets decided sooner. */
  rising: z.boolean().default(false),
  venue: z.enum(VENUES).optional(),
  /** Deal straight away instead of waiting for friends. */
  startNow: z.boolean(),
});
export type CreateTable = z.infer<typeof createTableSchema>;

export const tableIdSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9]{6}$/);

export const actSchema = z.object({
  /** Identifies the turn being answered, so a late or doubled click cannot act on the next one. */
  turnId: z.number().int(),
  action: z.discriminatedUnion('type', [
    z.object({ type: z.literal('fold') }),
    z.object({ type: z.literal('check') }),
    z.object({ type: z.literal('call') }),
    z.object({ type: z.literal('raise'), to: z.number().int().positive() }),
  ]),
});
export type Act = z.infer<typeof actSchema>;

export const addBotSchema = z.object({ seat: z.number().int().min(0).max(SEAT_COUNT - 1), level: z.enum(BOT_LEVELS) });
export const removeSeatSchema = z.object({ seat: z.number().int().min(0).max(SEAT_COUNT - 1) });
export const turnSecondsSchema = createTableSchema.pick({ turnSeconds: true });
export const risingSchema = z.object({ rising: z.boolean() });
export const venueSchema = z.object({ venue: z.enum(VENUES) });
export const showSchema = z.object({
  /** The number of the hand they belong to, so a late click cannot show the cards of another one. */
  hand: z.number().int(),
  /** Which of your two cards. */
  cards: z.array(z.literal([0, 1])).min(1).max(2),
});
export const pauseSchema = z.object({ paused: z.boolean() });
export const awaySchema = z.object({ away: z.boolean() });
export const reactSchema = z.object({ reaction: z.enum(REACTIONS) });

export type TableSettings = Omit<CreateTable, 'bots' | 'names' | 'startNow' | 'venue'>;

export interface SeatView {
  seat: number;
  name: string;
  kind: 'human' | 'bot';
  level: BotLevel | null;
  temper: Temper | null;
  mask: Mask;
  /** The backs of this player's cards. */
  back: Back;
  isHost: boolean;
  connected: boolean;
  away: boolean;
  stack: number;
  /** Null when this player has no part in the current hand. */
  hand: {
    bet: number;
    folded: boolean;
    allIn: boolean;
    lastAction: { label: ActionLabel; amount: number } | null;
    /** Empty once folded. A null card is face down. */
    cards: (Card | null)[];
    /**
     * How likely this hand wins, in percent. Only once nobody can bet any more and all hands are face up, and
     * worked out from nothing but those cards and the board.
     */
    odds: number | null;
  } | null;
}

export interface HandView {
  number: number;
  street: Street;
  board: Card[];
  /** Chips already swept into the middle. */
  collected: number;
  /** All chips in play, including bets still in front of players. */
  pot: number;
  sidePots: number[];
  button: number;
  toAct: number | null;
  turn: { id: number; remainingMs: number; totalMs: number } | null;
  /** Everyone left is all in and the remaining cards are dealt face up without betting. */
  runout: boolean;
  result: HandResult | null;
  /** Which of their two cards the winner has turned over after everyone else folded. */
  bared: number[];
}

export interface TableView {
  id: string;
  /**
   * lobby: not started. waiting: started, but not enough players right now. over: whoever loses all chips is
   * out, and now either one player has everything or only bots are left.
   */
  phase: 'lobby' | 'playing' | 'waiting' | 'over';
  /** The host stopped the game for everyone. No clock runs and nobody can act until it goes on. */
  paused: boolean;
  settings: TableSettings;
  blinds: {
    /** The small blind right now. The big blind is always twice as much. */
    small: number;
    /** After how many hands they go up, counting the current one. Null if they stay the same. */
    upIn: number | null;
  };
  /** Where the table stands. Anyone at the table can move it, and everyone moves along. */
  venue: Venue;
  /** What lies on the table. It belongs to the host. */
  cloth: Cloth;
  /** Who moved it there, unless that was you or nobody has moved it yet. */
  movedBy: string | null;
  seats: (SeatView | null)[];
  hand: HandView | null;
  /** People watching until a seat is free. */
  watching: number;
  you: {
    /** Null while watching and waiting for a seat. */
    seat: number | null;
    /** Place in the queue for a seat, starting at 1. */
    queue: number | null;
    isHost: boolean;
    /** The host, or anyone while the host is not connected, so a paused table is never stuck. */
    mayResume: boolean;
    away: boolean;
    /** You lost everything and are out until a new game starts. */
    out: boolean;
    /** Such as "Pair of nines". */
    holding: string | null;
    legal: LegalActions | null;
    /** You won because everyone folded, and can turn over your cards for as long as this clock runs. */
    show: { remainingMs: number; totalMs: number } | null;
  };
}

export interface OpenTable {
  id: string;
  hostName: string;
  players: number;
  phase: TableView['phase'];
}

export type Reply<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type Ack<T = object> = (reply: Reply<T>) => void;

export interface ClientToServerEvents {
  'table:create': (input: CreateTable, ack: Ack<{ tableId: string }>) => void;
  'table:enter': (input: { tableId: string }, ack: Ack) => void;
  'table:leave': (ack: Ack) => void;
  'table:start': (ack: Ack) => void;
  'table:act': (input: Act, ack: Ack) => void;
  'table:restart': (ack: Ack) => void;
  'table:away': (input: { away: boolean }, ack: Ack) => void;
  'table:pause': (input: z.infer<typeof pauseSchema>, ack: Ack) => void;
  'table:turn-seconds': (input: z.infer<typeof turnSecondsSchema>, ack: Ack) => void;
  'table:rising': (input: z.infer<typeof risingSchema>, ack: Ack) => void;
  'table:show': (input: z.infer<typeof showSchema>, ack: Ack) => void;
  'table:venue': (input: z.infer<typeof venueSchema>, ack: Ack) => void;
  'table:add-bot': (input: z.infer<typeof addBotSchema>, ack: Ack) => void;
  'table:remove-seat': (input: z.infer<typeof removeSeatSchema>, ack: Ack) => void;
  'table:react': (input: { reaction: Reaction }, ack: Ack) => void;
  'tables:mine': (ack: Ack<{ tables: OpenTable[] }>) => void;
}

export interface ServerToClientEvents {
  'table:state': (view: TableView) => void;
  'table:reaction': (event: { seat: number; reaction: Reaction }) => void;
  'table:quip': (event: { seat: number; quip: Quip }) => void;
  'table:closed': (message: string) => void;
  /** You earned gold with the hand that just ended. */
  earned: (earned: Earned) => void;
}
