import { type ActionLabel, BOT_LEVELS, type BotLevel, type Card, type HandResult, type LegalActions, type Street } from '@poker/engine';
import { z } from 'zod';

export const SEAT_COUNT = 8;
/** People who can watch a full table. They get the next free seat in the order they came. */
export const MAX_WAITING = 17;
export const STARTING_CHIPS = [1000, 2000, 5000, 10000] as const;
export const SMALL_BLINDS = [5, 10, 25, 50] as const;
export const TURN_SECONDS = [15, 30, 60, 90] as const;

export const REACTIONS = ['😂', '😮', '😎', '😭', '🤔', '👏', '🔥', 'Nice hand', 'Bluff?', 'So close'] as const;
export type Reaction = (typeof REACTIONS)[number];

// ---------------------------------------------------------------------------
// Accounts, sent over HTTP
// ---------------------------------------------------------------------------

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Use at least 3 characters for your username.')
  .max(16, 'Use at most 16 characters for your username.')
  .regex(/^[A-Za-z0-9_-]+$/, 'Usernames can only have letters, numbers, hyphens and underscores.');

export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters for your password.')
  .max(128, 'Use at most 128 characters for your password.');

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
}

// ---------------------------------------------------------------------------
// Table messages, sent over the socket
// ---------------------------------------------------------------------------

const oneOf = <const T extends readonly [number, ...number[]]>(values: T) => z.literal([...values] as T[number][]);

export const createTableSchema = z.object({
  bots: z.array(z.enum(BOT_LEVELS)).max(SEAT_COUNT - 1),
  startingChips: oneOf(STARTING_CHIPS),
  smallBlind: oneOf(SMALL_BLINDS),
  turnSeconds: oneOf(TURN_SECONDS),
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
export const awaySchema = z.object({ away: z.boolean() });
export const reactSchema = z.object({ reaction: z.enum(REACTIONS) });

export type TableSettings = Omit<CreateTable, 'bots' | 'startNow'>;

export interface SeatView {
  seat: number;
  name: string;
  kind: 'human' | 'bot';
  level: BotLevel | null;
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
}

export interface TableView {
  id: string;
  /** lobby: not started. paused: started, but not enough players right now. */
  phase: 'lobby' | 'playing' | 'paused';
  settings: TableSettings;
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
    away: boolean;
    outOfChips: boolean;
    /** Such as "Pair of nines". */
    holding: string | null;
    legal: LegalActions | null;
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
  'table:rebuy': (ack: Ack) => void;
  'table:away': (input: { away: boolean }, ack: Ack) => void;
  'table:add-bot': (input: z.infer<typeof addBotSchema>, ack: Ack) => void;
  'table:remove-seat': (input: z.infer<typeof removeSeatSchema>, ack: Ack) => void;
  'table:react': (input: { reaction: Reaction }, ack: Ack) => void;
  'tables:mine': (ack: Ack<{ tables: OpenTable[] }>) => void;
}

export interface ServerToClientEvents {
  'table:state': (view: TableView) => void;
  'table:reaction': (event: { seat: number; reaction: Reaction }) => void;
  'table:closed': (message: string) => void;
}
