import {
  type Action, advance, applyAction, type BotLevel, botView, collectBets, collectedPots, createDeck, decide, describeHand, Habits,
  type HandState, IllegalActionError, isRunout, legalActions, playerAt, potTotal, type Random, type RandomInt, seededRandom, shuffle,
  startHand, type Temper, winChances,
} from '@poker/engine';
import {
  BOT_NAMES, type BotName, BOTS, type Earned, type Feat, HANDS_PER_BLIND, LAST_STANDING, type Look, lookOf, MAX_WAITING, nextBlind, nextBot,
  type OpenTable, type Quip, type Reaction, SEAT_COUNT, SEATING_ORDER, type SeatView, type TableSettings, type TableView, type Venue,
} from '@poker/protocol';
import { problems } from '@poker/protocol/messages';
import { dealt, PACE, RUNOUT } from '@poker/protocol/pace';
import type { HandRecord, User } from './accounts.ts';
import { isBluff, rewardFor } from './rewards.ts';

interface Occupant {
  /** The account id for people, a made-up id for bots. */
  id: string;
  name: string;
  kind: 'human' | 'bot';
  level: BotLevel | null;
  look: Look;
  /** Chips between hands. During a hand the hand itself holds the live number. */
  stack: number;
  away: boolean;
  missedTurns: number;
  /** Leaves as soon as the current hand allows it. */
  leaving: boolean;
}

export interface TableSnapshot {
  id: string;
  /** Tables stored by older versions do not have rising blinds. */
  settings: Omit<TableSettings, 'rising'> & { rising?: boolean };
  /** The small blind right now, and the number of the hand it was first used in. Older tables do not have it. */
  blinds?: { small: number; since: number };
  hostId: string | null;
  started: boolean;
  /** Tables stored by older versions do not have it. */
  paused?: boolean;
  venue?: Venue;
  button: number | null;
  handNumber: number;
  seats: (Pick<Occupant, 'id' | 'name' | 'kind' | 'level' | 'stack' | 'away'> & { look?: Partial<Record<keyof Look, string>> } | null)[];
  /** Chips of everyone who left, by id. Tables stored by older versions do not have it. */
  gone?: Record<string, number>;
}

export interface TableHooks {
  randomInt: RandomInt;
  /** Multiplies every pause between steps. Tests use 0. */
  pace: number;
  save: (snapshot: TableSnapshot) => void;
  handFinished: (records: HandRecord[]) => void;
  /** Someone did something worth celebrating outside of the cards that were played. */
  feat: (userId: string, feat: Feat) => void;
  /** Called once the last person has left. */
  empty: () => void;
  /** Something went wrong and the table closed. What was stored last is still good. */
  failed: () => void;
}

/** A problem the player can understand and act on. */
export class TableError extends Error {}

/** Where updates for one open browser tab go. */
export interface Listener {
  state: (view: TableView) => void;
  reaction: (event: { seat: number; reaction: Reaction }) => void;
  quip: (event: { seat: number; quip: Quip }) => void;
  earned: (earned: Earned) => void;
  /** This person has no seat any more, for the given reason. Nothing else follows. */
  closed: (reason: string) => void;
}

/** A stored table can have a bot that is not in the list any more. */
const botOf = (name: string) => (Object.hasOwn(BOTS, name) ? BOTS[name as BotName] : null);
const temperOf = ({ kind, name }: Occupant): Temper | null => (kind === 'bot' ? (botOf(name)?.temper ?? null) : null);
const botLook = (name: string): Look => lookOf(name, { mask: botOf(name)?.mask });

const ms = (seconds: number): number => Math.round(seconds * 1000);

/** Only what is certain is shown as 0 or 100. */
const percent = (chance: number): number => (chance === 0 || chance === 1 ? chance * 100 : Math.min(99, Math.max(1, Math.round(chance * 100))));

/** Pauses in milliseconds. They leave room for the cards, chips and camera to move in the browser, and for a breath after that. */
const PAUSE = {
  /** After the last card is dealt, everyone looks at theirs. */
  look: 900,
  /** The chips of the last move come to rest before everything goes into the middle. */
  settle: { bet: ms(PACE.chips) + 150, other: 550 },
  collect: ms(PACE.chips) + 250,
  /** The turn and the river each get a show of their own. After the smash, the dust has to settle. */
  reveal: {
    preflop: 0,
    flop: ms(PACE.flopTurn + 2 * PACE.flopGap + PACE.flip) + 250,
    turn: ms(PACE.turn) + 900,
    river: ms(PACE.river) + 1500,
  },
  /** When everyone is all in, the hands are turned face up. This is the one moment to take them in before the cards come. */
  open: 1800,
  /** From then on nobody has to think any more, so there are no breaks between the cards. */
  runout: { preflop: 0, flop: ms(RUNOUT.flop), turn: ms(RUNOUT.turn), river: ms(PACE.riverAllIn) + 1500 },
  foldWin: 3600,
  /** When someone wins because everyone folded, they can turn over their cards. */
  choice: 5200,
  /** A bot takes a moment before it does that, and then everyone has a look. */
  hesitate: 1500,
  bared: 3400,
  showdown: 7600,
  /** Before the table moves on for someone who left or is on a break. */
  absent: 350,
} as const;

const MISSED_TURNS_ALLOWED = 2;

/** How often bots show their cards after everyone folded, in percent. Weak hands are a bluff, the others prove that it was none. */
const SHOWS: Record<Temper, { bluff: number; proof: number }> = {
  reckless: { bluff: 40, proof: 12 },
  patient: { bluff: 4, proof: 40 },
  bluffer: { bluff: 60, proof: 8 },
};

/** How often bots say something, in percent. */
const TALKS = { showdown: 60, allIn: 55, steal: 25 } as const;

/** The picture needs this long to change for everyone, so nobody can make it flicker. */
const VENUE_REST_MS = 4000;

/** How long the others wait for a host who lost the connection before one of them takes over. */
const HOST_GONE_MS = 60_000;

export class Table {
  readonly id: string;
  private settings: TableSettings;
  private blinds: { small: number; since: number };
  private readonly hooks: TableHooks;
  private readonly seats: (Occupant | null)[];
  /** People watching until a seat is free. Bots give up theirs as soon as the current hand is over. */
  private waiting: Occupant[] = [];
  /** What people had when they left, so nobody gets new chips by leaving and coming back. */
  private readonly gone: Map<string, number>;
  private readonly listeners = new Map<string, Set<Listener>>();
  private hostId: string | null;
  /** The real host, while someone else stands in for them. */
  private absentHostId: string | null = null;
  private hostTimer: NodeJS.Timeout | null = null;
  private started: boolean;
  private button: number | null;
  private handNumber: number;
  private hand: HandState | null = null;
  /** Which of their cards the winner of this hand has turned over after everyone else folded. */
  private bared: number[] = [];
  /** The chances of everyone who is all in, for the board they were worked out on. */
  private odds: { hand: number; board: number; chances: ReadonlyMap<number, number> } | null = null;
  /** The worst chance everyone had in this hand while they were all in. */
  private readonly worst = new Map<number, number>();
  /** What bots have noticed about how everyone plays. */
  private readonly habits = new Habits();
  private turn: { id: number; endsAt: number; totalMs: number } | null = null;
  private lastTurnId = 0;
  /** What the table does next by itself, such as dealing a card, and when. It waits while the game is paused. */
  private next: { at: number; step: () => void } | null = null;
  private timer: NodeJS.Timeout | null = null;
  private pausedAt: number | null;
  /** How long the game has been paused in total. */
  private pausedFor = 0;
  private venue: Venue;
  private lastMove: { by: string; name: string; at: number } | null = null;
  private closed = false;
  private idleSince = Date.now();

  constructor(snapshot: TableSnapshot, hooks: TableHooks) {
    this.id = snapshot.id;
    this.settings = { ...snapshot.settings, rising: snapshot.settings.rising ?? false };
    this.blinds = snapshot.blinds ?? { small: snapshot.settings.smallBlind, since: 1 };
    this.venue = snapshot.venue ?? 'saloon';
    this.hooks = hooks;
    this.started = snapshot.started;
    this.pausedAt = snapshot.paused ? Date.now() : null;
    this.button = snapshot.button;
    this.handNumber = snapshot.handNumber;
    this.seats = snapshot.seats.map((s) => s && { ...s, look: s.kind === 'bot' ? botLook(s.name) : lookOf(s.id, s.look), missedTurns: 0, leaving: false });
    this.gone = new Map(Object.entries(snapshot.gone ?? {}));
    // Whoever was only waiting for a seat is not stored, and a table without a host could never go on.
    const people = snapshot.seats.flatMap((s) => (s?.kind === 'human' ? [s.id] : []));
    this.hostId = people.find((id) => id === snapshot.hostId) ?? people[0] ?? null;
  }

  static create(
    id: string, host: User, settings: TableSettings, bots: readonly BotLevel[], hooks: TableHooks, venue: Venue = 'saloon', names: readonly BotName[] = [],
  ): Table {
    const table = new Table(
      {
        id, settings, venue, hostId: null, started: false, button: null, handNumber: 0,
        seats: new Array<null>(SEAT_COUNT).fill(null),
      },
      hooks,
    );
    table.seats[0] = table.person(host);
    table.hostId = host.id;
    // Seat opponents in pairs. With an odd count one sits directly opposite the host.
    const order = bots.length % 2 === 1 ? SEATING_ORDER.slice(1) : [3, 5, 1, 7, 2, 6];
    bots.forEach((level, i) => {
      table.seats[order[i]!] = table.bot(level, names[i]);
    });
    table.save();
    return table;
  }

  // --- People coming and going ---------------------------------------------

  /** Seats the user if needed and sends them every update until the returned function is called. */
  enter(user: User, listener: Listener): () => void {
    this.sit(user);
    const own = this.listeners.get(user.id) ?? new Set();
    own.add(listener);
    this.listeners.set(user.id, own);
    const occupant = this.find(user.id);
    if (occupant?.away && occupant.missedTurns > 0) {
      occupant.away = false;
      occupant.missedTurns = 0;
    }
    if (user.id === this.absentHostId) {
      this.hostId = user.id;
      this.absentHostId = null;
    }
    this.watchHost();
    this.changed();
    return () => {
      own.delete(listener);
      if (own.size === 0 && this.listeners.get(user.id) === own) this.listeners.delete(user.id);
      if (this.listeners.size === 0) this.idleSince = Date.now();
      this.watchHost();
      this.publish();
    };
  }

  /**
   * Someone has to deal, start a new game and take away empty seats. If the host stays disconnected, the next
   * person does that until they are back.
   */
  private watchHost(): void {
    const needed = !this.closed && this.listeners.size > 0 && this.hostId !== null && !this.listeners.has(this.hostId);
    if (!needed) {
      if (this.hostTimer) clearTimeout(this.hostTimer);
      this.hostTimer = null;
      return;
    }
    this.hostTimer ??= this.later(HOST_GONE_MS, () => {
      this.hostTimer = null;
      this.absentHostId ??= this.hostId;
      this.hostId = this.nextHost();
      this.save();
      this.changed();
    });
  }

  /** Whoever sits down first and is connected. If nobody is, anyone who still has a seat. */
  private nextHost(): string | null {
    const people = [...this.seats, ...this.waiting].filter((o) => o?.kind === 'human' && !o.leaving);
    return (people.find((o) => this.listeners.has(o!.id)) ?? people[0])?.id ?? null;
  }

  private sit(user: User): void {
    const present = this.find(user.id);
    if (present) {
      present.leaving = false;
      present.look = lookOf(user.id, user.look);
      this.gone.delete(user.id);
      return;
    }
    if (this.waiting.length >= MAX_WAITING) throw new TableError(problems.queueFull);

    const occupant = this.person(user);
    occupant.stack = this.gone.get(user.id) ?? occupant.stack;
    this.gone.delete(user.id);
    const free = this.freeSeat();
    if (free === null) this.waiting.push(occupant);
    else this.seats[free] = occupant;
    this.hostId ??= user.id;
    this.save();
  }

  leave(userId: string): void {
    const occupant = this.find(userId);
    if (occupant) this.dismiss(occupant, problems.left);
  }

  removeSeat(byUserId: string, seat: number): void {
    this.requireHost(byUserId);
    const occupant = this.seats[seat];
    if (!occupant) throw new TableError(problems.seatEmpty);
    if (occupant.id === byUserId) throw new TableError(problems.ownSeat);
    // Being removed counts as folding, so a host could otherwise win every pot that way.
    const player = this.hand?.players.find((p) => p.seat === seat);
    if (occupant.kind === 'human' && player && !player.folded && this.hand?.phase !== 'complete') throw new TableError(problems.inHand);
    this.dismiss(occupant, problems.removed);
  }

  /** Every browser tab of someone who lost their seat has to know, or it would show an old picture forever. */
  private dismiss(occupant: Occupant, reason: string): void {
    const listeners = this.listeners.get(occupant.id) ?? [];
    this.listeners.delete(occupant.id);
    this.remove(occupant);
    for (const listener of listeners) listener.closed(reason);
  }

  addBot(byUserId: string, seat: number, level: BotLevel): void {
    this.requireHost(byUserId);
    if (this.seats[seat]) throw new TableError(problems.seatTaken);
    this.seats[seat] = this.bot(level);
    this.save();
    this.changed();
  }

  private remove(occupant: Occupant): void {
    occupant.leaving = true;
    this.gone.set(occupant.id, occupant.stack);
    this.waiting = this.waiting.filter((o) => o !== occupant);
    const seat = this.seats.indexOf(occupant);
    const inHand = this.hand?.players.some((p) => p.seat === seat);
    if (seat >= 0 && !inHand) this.seats[seat] = null;

    if (this.absentHostId === occupant.id) this.absentHostId = null;
    if (this.hostId === occupant.id) this.hostId = this.nextHost();
    if (this.hostId === null) {
      // Nobody is left to finish the hand, so it counts as folded.
      if (this.hand && this.hand.phase !== 'complete') this.record(this.hand);
      this.close();
      this.hooks.empty();
      return;
    }
    this.watchHost();
    this.save();
    if (inHand && this.turn && this.hand?.toAct === seat) this.act({ type: 'fold' });
    else this.changed();
  }

  // --- Things players do ----------------------------------------------------

  start(byUserId: string): void {
    this.requireHost(byUserId);
    if (this.started) return;
    if (this.seats.filter(Boolean).length < 2) throw new TableError(problems.players);
    this.started = true;
    this.save();
    this.changed();
  }

  playerActs(userId: string, turnId: number, action: Action): void {
    if (this.pausedAt !== null) throw new TableError(problems.paused);
    const seat = this.seats.findIndex((o) => o?.id === userId);
    if (!this.turn || !this.hand || seat < 0 || this.hand.toAct !== seat || this.turn.id !== turnId) {
      throw new TableError(problems.late);
    }
    const occupant = this.seats[seat]!;
    try {
      this.act(action);
    } catch (error) {
      if (error instanceof IllegalActionError) throw new TableError(error.message);
      throw error;
    }
    occupant.missedTurns = 0;
  }

  /** Everyone at the table starts over with the same chips. Only possible once the last game is decided. */
  restart(byUserId: string): void {
    this.requireHost(byUserId);
    if (!this.over) throw new TableError(problems.notOver);
    for (const occupant of [...this.seats, ...this.waiting]) if (occupant) occupant.stack = this.settings.startingChips;
    this.gone.clear();
    this.handNumber = 0;
    this.blinds = { small: this.settings.smallBlind, since: 1 };
    this.button = null;
    this.save();
    this.changed();
  }

  /** Stops the dealer, the bots and every clock, or lets them carry on exactly where they stopped. */
  setPaused(byUserId: string, paused: boolean): void {
    if (paused) this.requireHost(byUserId);
    else if (!this.mayResume(byUserId)) throw new TableError(problems.host);
    if (paused === (this.pausedAt !== null)) return;
    if (this.pausedAt !== null) this.pausedFor += Date.now() - this.pausedAt;
    this.pausedAt = paused ? Date.now() : null;
    this.schedule();
    this.save();
    this.skipAway();
  }

  /** Nobody should be stuck at a paused table because the host lost the connection or went home. */
  private mayResume(userId: string): boolean {
    return userId === this.hostId || this.hostId === null || !this.listeners.has(this.hostId);
  }

  /**
   * Changes how long everyone may think, also in the middle of a hand. Whoever is thinking right now gets
   * the longer time at once. A shorter one waits for the next turn, so it never cuts anybody off.
   */
  setTurnSeconds(byUserId: string, turnSeconds: TableSettings['turnSeconds']): void {
    this.requireHost(byUserId);
    this.settings = { ...this.settings, turnSeconds };
    this.save();
    const { turn, hand } = this;
    const thinking = turn && hand ? this.seats[hand.toAct!] : null;
    const extra = turn ? turnSeconds * 1000 - turn.totalMs : 0;
    if (turn && thinking?.kind === 'human' && extra > 0) {
      this.turn = { id: turn.id, endsAt: turn.endsAt + extra, totalMs: turn.totalMs + extra };
      this.waitFor(thinking, this.turn.endsAt);
    }
    this.publish();
  }

  /** From now on the blinds go up every few hands, or they stay where they are by now. */
  setRising(byUserId: string, rising: boolean): void {
    this.requireHost(byUserId);
    if (rising === this.settings.rising) return;
    this.settings = { ...this.settings, rising };
    this.blinds.since = Math.max(1, this.handNumber);
    this.save();
    this.publish();
  }

  /** Takes the whole table to another place. Everyone may do that, also while they wait for a seat. */
  setVenue(byUserId: string, venue: Venue): void {
    const by = this.find(byUserId);
    if (!by) throw new TableError(problems.notSeated);
    if (venue === this.venue) return;
    if (this.lastMove && Date.now() - this.lastMove.at < VENUE_REST_MS) throw new TableError(problems.justMoved);
    this.venue = venue;
    this.lastMove = { by: by.id, name: by.name, at: Date.now() };
    this.save();
    this.publish();
  }

  /**
   * Whoever won because everyone else folded may turn over one or both of their cards. Nobody else can do that
   * for them, and it is over as soon as the next hand begins.
   */
  showCards(userId: string, handNumber: number, cards: readonly number[]): void {
    if (this.pausedAt !== null) throw new TableError(problems.paused);
    const seat = this.loneWinner;
    if (seat === null || this.seats[seat]?.id !== userId || handNumber !== this.handNumber || !this.next) throw new TableError(problems.tooLate);
    this.bare(cards);
    const { hand } = this;
    if (hand && this.bared.length === 2 && isBluff(playerAt(hand, seat).hole, hand.board)) this.hooks.feat(userId, 'bluff');
  }

  /** Turns over cards of the winner and gives everyone time to look at them. */
  private bare(cards: readonly number[]): void {
    const fresh = [...new Set(cards)].filter((card) => !this.bared.includes(card));
    if (fresh.length === 0 || !this.next) return;
    this.bared = [...this.bared, ...fresh];
    this.after(Math.max(this.next.at - this.now(), PAUSE.bared * this.hooks.pace), this.next.step);
    this.publish();
  }

  /** The seat that won the last hand because everyone else folded. Their cards are still their secret. */
  private get loneWinner(): number | null {
    const result = this.hand?.result;
    return result?.shown.length === 0 ? (result.payouts[0]?.seat ?? null) : null;
  }

  react(userId: string, reaction: Reaction): void {
    const seat = this.seats.findIndex((o) => o?.id === userId);
    if (seat < 0) throw new TableError(problems.sit);
    this.showReaction(seat, reaction);
  }

  /** Shows someone in what they have just put on. */
  dress(user: User): void {
    const occupant = this.find(user.id);
    if (!occupant) return;
    const look = lookOf(user.id, user.look);
    if (look.mask === occupant.look.mask && look.back === occupant.look.back && look.cloth === occupant.look.cloth) return;
    occupant.look = look;
    this.save();
    this.publish();
  }

  /** Tells someone what they got for a hand, in every window they have open here. */
  tellEarned(userId: string, earned: Earned): void {
    for (const listener of this.listeners.get(userId) ?? []) listener.earned(earned);
  }

  private showReaction(seat: number, reaction: Reaction): void {
    for (const listeners of this.listeners.values()) {
      for (const listener of listeners) listener.reaction({ seat, reaction });
    }
  }

  /** Lets a bot say something that suits what it is like. */
  private say(seat: number, moment: Quip['moment'], delay: number): void {
    const bot = this.seats[seat];
    const temper = bot && temperOf(bot);
    if (!temper) return;
    const quip = { temper, moment, pick: this.hooks.randomInt(1000) };
    this.later(delay * this.hooks.pace, () => {
      // It may have been sent away in the meantime.
      if (this.closed || this.seats[seat] !== bot) return;
      for (const listeners of this.listeners.values()) for (const listener of listeners) listener.quip({ seat, quip });
    });
  }

  private chance(percent: number): boolean {
    return this.hooks.randomInt(100) < percent;
  }

  /** Good enough for anything but the shuffle, and much faster. */
  private quickRandom(): Random {
    return seededRandom(this.hooks.randomInt(2 ** 32));
  }

  setAway(userId: string, away: boolean): void {
    const occupant = this.find(userId);
    if (!occupant) throw new TableError(problems.notSeated);
    occupant.away = away;
    occupant.missedTurns = 0;
    this.save();
    this.skipAway();
  }

  /** Nobody has to watch the clock of someone who has just said they are not here. During a pause that has to wait. */
  private skipAway(): void {
    const acting = this.turn && this.hand && this.seats[this.hand.toAct!];
    if (acting?.away && this.pausedAt === null) this.act(this.passiveMove(this.hand!));
    else this.changed();
  }

  // --- The hand -------------------------------------------------------------

  /** Tells everyone what changed and deals the next hand if the table was waiting for that. */
  private changed(): void {
    if (this.closed) return;
    if (!this.hand && !this.next && this.started && this.pausedAt === null) this.nextHand();
    else {
      if (!this.hand) this.tidy();
      this.publish();
    }
  }

  /** The time at this table. It stands still while the game is paused. */
  private now(): number {
    return (this.pausedAt ?? Date.now()) - this.pausedFor;
  }

  /** Does something in a while. If that goes wrong, only this table closes and all other games go on. */
  private later(ms: number, run: () => void): NodeJS.Timeout {
    return setTimeout(() => {
      try {
        run();
      } catch (error) {
        console.error(`Table ${this.id} had to close:`, error);
        if (this.closed) return;
        const listeners = [...this.listeners.values()].flatMap((own) => [...own]);
        this.listeners.clear();
        this.close();
        this.hooks.failed();
        for (const listener of listeners) listener.closed(problems.failed);
      }
    }, ms);
  }

  private after(ms: number, step: () => void): void {
    this.next = { at: this.now() + ms, step };
    this.schedule();
  }

  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const { next } = this;
    if (!next || this.pausedAt !== null) return;
    this.timer = this.later(Math.max(0, next.at - this.now()), () => {
      this.timer = null;
      this.next = null;
      if (!this.closed) next.step();
    });
  }

  private pause(ms: number, step: () => void): void {
    this.after(ms * this.hooks.pace, step);
  }

  /**
   * Clears out leavers and seats people who are waiting. Bots make room, but one that is still in the game
   * does not have to go for somebody without chips. Only safe between hands.
   */
  private tidy(): void {
    this.seats.forEach((occupant, seat) => {
      if (occupant?.leaving) this.seats[seat] = null;
    });
    for (const person of this.waiting.splice(0)) {
      const bots = this.seats.flatMap((o, at) => (o?.kind === 'bot' ? [{ at, out: o.stack === 0 }] : []));
      const seat = this.freeSeat() ?? (bots.find((bot) => bot.out) ?? (person.stack > 0 ? bots[0] : undefined))?.at ?? -1;
      if (seat < 0) this.waiting.push(person);
      else this.seats[seat] = person;
    }
  }

  private nextHand(): void {
    this.hand = null;
    this.turn = null;
    this.bared = [];
    this.odds = null;
    this.worst.clear();
    this.tidy();
    this.save();

    const ready = this.seats.flatMap((o, seat) =>
      o && o.stack > 0 && !o.away && (o.kind === 'bot' || this.listeners.has(o.id)) ? [{ seat, stack: o.stack, kind: o.kind }] : [],
    );
    if (ready.length < 2 || !ready.some((p) => p.kind === 'human')) {
      this.publish();
      return;
    }

    const last = this.button ?? this.hooks.randomInt(SEAT_COUNT);
    this.button = (ready.find((p) => p.seat > last) ?? ready[0])!.seat;
    this.handNumber++;
    if (this.settings.rising && this.handNumber >= this.blinds.since + HANDS_PER_BLIND) {
      this.blinds = { small: nextBlind(this.blinds.small), since: this.handNumber };
    }
    this.hand = startHand({
      seats: ready,
      button: this.button,
      smallBlind: this.blinds.small,
      bigBlind: this.blinds.small * 2,
      deck: shuffle(createDeck(), this.hooks.randomInt),
    });
    this.publish();
    this.pause(ms(dealt(ready.length, this.handNumber === 1)) + PAUSE.look, () => this.continue());
  }

  /** Moves on to whatever the hand needs next. */
  private continue(): void {
    const hand = this.hand;
    if (!hand || hand.phase === 'complete') return;
    if (hand.phase === 'betting') { this.beginTurn(hand); return; }

    this.hand = advance(hand);
    if (this.hand.phase === 'complete') { this.finish(this.hand); return; }
    this.publish();
    const { street } = this.hand;
    this.pause(isRunout(this.hand) ? PAUSE.runout[street] : PAUSE.reveal[street], () => this.continue());
  }

  private beginTurn(hand: HandState): void {
    const occupant = this.seats[hand.toAct!];
    if (!occupant || occupant.leaving || occupant.away) {
      this.publish();
      const move = occupant?.leaving ? { type: 'fold' as const } : this.passiveMove(hand);
      this.pause(PAUSE.absent, () => this.act(move));
      return;
    }

    const totalMs = this.settings.turnSeconds * 1000;
    this.turn = { id: ++this.lastTurnId, endsAt: this.now() + totalMs, totalMs };
    this.publish();
    if (occupant.kind === 'bot') {
      const view = botView(hand, (seat) => this.habits.of(this.seats[seat]?.id));
      const action = decide(view, occupant.level!, this.quickRandom(), temperOf(occupant));
      this.pause(this.thinkingTime(hand, action), () => {
        this.act(action);
        // What it says is the same with aces and with nothing, so it gives nothing away.
        const allIn = this.hand?.players.find((p) => p.seat === hand.toAct)?.lastAction?.label === 'all in';
        if (allIn && this.chance(TALKS.allIn)) this.say(hand.toAct!, 'allIn', 500);
      });
      return;
    }
    this.waitFor(occupant, this.turn.endsAt);
  }

  /** A short grace period makes up for the time the last click needs to arrive. */
  private waitFor(occupant: Occupant, endsAt: number): void {
    this.after(endsAt - this.now() + 400, () => this.turnRanOut(occupant));
  }

  /** Bots take longer over decisions that matter, so they do not all act at the same rhythm. */
  private thinkingTime(hand: HandState, action: Action): number {
    const spread = this.hooks.randomInt(1000);
    if (action.type === 'fold') return 900 + spread;
    const cost = action.type === 'raise' ? action.to : (legalActions(hand)?.callAmount ?? 0);
    const weight = Math.min(1, cost / (hand.bigBlind * 25));
    return 1100 + spread + weight * 1800;
  }

  private turnRanOut(occupant: Occupant): void {
    if (!this.hand) return;
    occupant.missedTurns++;
    if (occupant.missedTurns >= MISSED_TURNS_ALLOWED || !this.listeners.has(occupant.id)) occupant.away = true;
    this.act(this.passiveMove(this.hand));
  }

  /** What happens for someone who does not decide. */
  private passiveMove(hand: HandState): Action {
    return { type: legalActions(hand)?.canCheck ? 'check' : 'fold' };
  }

  private act(action: Action): void {
    if (!this.hand) return;
    this.hand = applyAction(this.hand, action);
    this.turn = null;
    if (this.hand.phase === 'betting') { this.continue(); return; }
    if (this.hand.phase === 'complete') { this.finish(this.hand); return; }
    this.publish();
    this.pause(action.type === 'call' || action.type === 'raise' ? PAUSE.settle.bet : PAUSE.settle.other, () => this.collect());
  }

  /** The betting on this street is over. All bets go into the middle before the next card comes. */
  private collect(): void {
    const { hand } = this;
    if (hand?.phase !== 'dealing') return;
    const bets = hand.players.some((p) => p.bet > 0);
    if (bets) {
      this.hand = collectBets(hand);
      this.publish();
    }
    // After the river no more cards come, and everyone gets to look at the hands before the winner is called.
    const opens = isRunout(hand) && hand.street !== 'river';
    this.pause(opens ? PAUSE.open : bets ? PAUSE.collect : 0, () => this.continue());
  }

  private finish(hand: HandState): void {
    this.record(hand);
    this.habits.learn(hand, (seat) => this.seats[seat]?.id);
    for (const player of hand.players) {
      const occupant = this.seats[player.seat];
      if (!occupant) continue;
      occupant.stack = player.stack;
      if (occupant.leaving) this.gone.set(occupant.id, player.stack);
    }
    this.save();
    const winner = this.loneWinner === null ? null : this.seats[this.loneWinner];
    const asked = winner?.kind === 'human' && !winner.leaving && !winner.away && this.listeners.has(winner.id);
    this.pause(winner === null ? PAUSE.showdown : asked ? PAUSE.choice : PAUSE.foldWin, () => this.nextHand());
    this.publish();
    if (winner === null) this.botReacts(hand);
    else if (winner?.kind === 'bot') this.botShows(hand, this.loneWinner!);
  }

  /** After taking a pot worth talking about, some bots cannot keep to themselves how they did it. */
  private botShows(hand: HandState, seat: number): void {
    const bot = this.seats[seat];
    const temper = bot && temperOf(bot);
    const won = hand.result!.payouts[0]!.amount;
    if (!temper || won < hand.bigBlind * 6) return;
    const { hole } = playerAt(hand, seat);
    const moment = isBluff(hole, hand.board) ? 'bluff' : 'proof';
    if (!this.chance(SHOWS[temper][moment])) {
      if (this.chance(TALKS.steal)) this.say(seat, 'steal', 1200);
      return;
    }
    this.pause(PAUSE.hesitate, () => {
      this.pause(PAUSE.bared, () => this.nextHand());
      this.bare([0, 1]);
      this.say(seat, moment, 700);
    });
  }

  /** Adds a hand to the results of the people in it. Has to run before their stacks are updated. */
  private record(hand: HandState): void {
    this.hooks.handFinished(hand.players.flatMap(({ seat, stack }) => {
      const occupant = this.seats[seat];
      if (occupant?.kind !== 'human') return [];
      const payout = hand.result?.payouts.find((p) => p.seat === seat)?.amount ?? 0;
      const { gold, feats } = rewardFor(hand, seat, this.worst.get(seat) ?? null);
      const beaten = this.beatenBy(hand, seat);
      if (beaten >= LAST_STANDING) feats.push('lastStanding');
      if (beaten >= SEAT_COUNT - 1) feats.push('fullTable');
      return [{ userId: occupant.id, won: payout > 0, payout, net: stack - occupant.stack, gold, feats }];
    }));
  }

  /** How many others have lost everything by the end of this hand, if that makes this player the winner of the game. */
  private beatenBy(hand: HandState, winner: number): number {
    const others = this.seats.flatMap((o, seat) => (o && !o.leaving && seat !== winner ? [hand.players.find((p) => p.seat === seat)?.stack ?? o.stack] : []));
    const left = [...others, ...this.waiting.map((o) => o.stack)].some((stack) => stack > 0);
    if (left || !hand.result || playerAt(hand, winner).stack === 0) return 0;
    // Whoever went home after losing everything counts as well, but not those who left with chips.
    return others.length + [...this.gone.values()].filter((stack) => stack === 0).length;
  }

  /** After a big showdown, a bot at the table sometimes has something to say about it. */
  private botReacts(hand: HandState): void {
    const won = hand.result?.payouts.reduce((sum, p) => sum + p.amount, 0) ?? 0;
    if (!hand.result?.shown.length || won < hand.bigBlind * 20 || !this.chance(TALKS.showdown)) return;
    const bots = hand.players.flatMap(({ seat }) => (this.seats[seat]?.kind === 'bot' && !this.seats[seat].leaving ? [seat] : []));
    const seat = bots[this.hooks.randomInt(Math.max(1, bots.length))];
    if (seat === undefined) return;
    const player = hand.players.find((p) => p.seat === seat);
    const wonIt = hand.result.payouts.some((p) => p.seat === seat);
    const lostIt = !wonIt && player !== undefined && !player.folded;
    const delay = ms(PACE.payWinner) + 1200;
    if (this.chance(65)) { this.say(seat, wonIt ? 'win' : lostIt ? 'lose' : 'watch', delay); return; }
    const options: Reaction[] = wonIt ? ['😎', '🔥', '😂'] : lostIt ? ['😭', 'So close', '😮'] : ['👏', 'Nice hand', '😮'];
    const reaction = options[this.hooks.randomInt(options.length)]!;
    this.later(delay * this.hooks.pace, () => this.showReaction(seat, reaction));
  }

  // --- What people see ------------------------------------------------------

  private publish(): void {
    if (this.closed) return;
    for (const [userId, listeners] of this.listeners) {
      const view = this.viewFor(userId);
      for (const listener of listeners) listener.state(view);
    }
  }

  private get phase(): TableView['phase'] {
    return this.hand ? 'playing' : !this.started ? 'lobby' : this.over ? 'over' : 'waiting';
  }

  /** Someone is out of chips, and either one player has them all or only bots are left. */
  private get over(): boolean {
    if (!this.started || this.hand) return false;
    const seated = this.seats.filter((o) => o !== null);
    const left = seated.filter((o) => o.stack > 0);
    return left.length < seated.length && (left.length < 2 || left.every((o) => o.kind === 'bot'));
  }

  /**
   * Everyone's chances once nobody can bet any more and all hands are face up. They come from nothing but the cards
   * that everyone sees by then, and nobody can do anything with them. With the last card on the table there is
   * nothing left to guess.
   */
  private chances(hand: HandState): ReadonlyMap<number, number> | null {
    const board = hand.board.length;
    if (!isRunout(hand) || board === 5) return null;
    if (this.odds?.hand !== this.handNumber || this.odds.board !== board) {
      const open = hand.players.filter((p) => !p.folded);
      const chances = winChances(open.map((p) => p.hole), hand.board, this.quickRandom());
      this.odds = { hand: this.handNumber, board, chances: new Map(open.map((p, i) => [p.seat, percent(chances[i]!)])) };
      for (const [seat, chance] of this.odds.chances) this.worst.set(seat, Math.min(chance, this.worst.get(seat) ?? 100));
    }
    return this.odds.chances;
  }

  /** Builds the table as one person sees it. Cards they may not see are never included. */
  private viewFor(userId: string): TableView {
    const { hand } = this;
    const seat = this.seats.findIndex((o) => o?.id === userId);
    const occupant = this.find(userId);
    const me = hand?.players.find((p) => p.seat === seat);
    const faceUp = hand ? isRunout(hand) || Boolean(hand.result?.shown.length) : false;
    const pots = hand && hand.phase !== 'complete' ? collectedPots(hand) : [];
    const odds = hand && this.chances(hand);
    const lone = this.loneWinner;
    const choosing = lone !== null && lone === seat && !occupant?.away && this.bared.length < 2 && this.next;
    const remainingMs = choosing ? Math.max(0, choosing.at - this.now()) : 0;

    const seats = this.seats.map((o, at): SeatView | null => {
      if (!o) return null;
      const player = hand?.players.find((p) => p.seat === at);
      const visible = at === seat || (faceUp && !player?.folded);
      const cards = player?.hole.map((card, i) => (visible || (at === lone && this.bared.includes(i)) ? card : null));
      return {
        seat: at,
        name: o.name,
        kind: o.kind,
        level: o.level,
        temper: temperOf(o),
        mask: o.look.mask,
        back: o.look.back,
        isHost: o.id === this.hostId,
        connected: o.kind === 'bot' || this.listeners.has(o.id),
        away: o.away || o.leaving,
        stack: player ? player.stack : o.stack,
        hand: player
          ? {
              bet: player.bet,
              folded: player.folded,
              allIn: player.allIn,
              lastAction: player.lastAction,
              cards: player.folded && at !== seat ? [] : cards!,
              odds: odds?.get(at) ?? null,
            }
          : null,
      };
    });

    return {
      id: this.id,
      phase: this.phase,
      paused: this.pausedAt !== null,
      settings: this.settings,
      blinds: {
        small: this.blinds.small,
        upIn: this.settings.rising ? this.blinds.since + HANDS_PER_BLIND - Math.max(1, this.handNumber) : null,
      },
      venue: this.venue,
      cloth: this.find(this.absentHostId ?? this.hostId ?? '')?.look.cloth ?? 'scene',
      movedBy: this.lastMove && this.lastMove.by !== userId ? this.lastMove.name : null,
      seats,
      hand: hand && {
        number: this.handNumber,
        street: hand.street,
        board: hand.board,
        collected: pots.reduce((sum, pot) => sum + pot.amount, 0),
        pot: potTotal(hand),
        sidePots: pots.length > 1 ? pots.map((pot) => pot.amount) : [],
        button: hand.button,
        toAct: this.turn ? hand.toAct : null,
        turn: this.turn && {
          id: this.turn.id,
          remainingMs: Math.max(0, this.turn.endsAt - this.now()),
          totalMs: this.turn.totalMs,
        },
        runout: isRunout(hand),
        result: hand.result,
        bared: this.bared,
      },
      watching: this.waiting.length,
      you: {
        seat: seat < 0 ? null : seat,
        queue: occupant && seat < 0 ? this.waiting.indexOf(occupant) + 1 : null,
        isHost: userId === this.hostId,
        mayResume: this.mayResume(userId),
        away: occupant?.away ?? false,
        out: occupant?.stack === 0 && (!me || hand?.phase === 'complete'),
        holding: me && hand && !me.folded ? describeHand(me.hole, hand.board) : null,
        legal: hand && this.turn && hand.toAct === seat ? legalActions(hand) : null,
        show: choosing ? { remainingMs, totalMs: Math.max(remainingMs, PAUSE.choice * this.hooks.pace) } : null,
      },
    };
  }

  // --- Housekeeping ---------------------------------------------------------

  has(userId: string): boolean {
    const occupant = this.find(userId);
    return occupant !== undefined && !occupant.leaving;
  }

  summary(): OpenTable {
    const present = this.seats.filter((o) => o !== null);
    return {
      id: this.id,
      hostName: (this.hostId && this.find(this.hostId)?.name) ?? '',
      players: present.length,
      phase: this.phase,
    };
  }

  /** Milliseconds since the last person disconnected, or 0 while someone is here. */
  idleFor(): number {
    return this.listeners.size > 0 ? 0 : Date.now() - this.idleSince;
  }

  snapshot(): TableSnapshot {
    return {
      id: this.id,
      settings: this.settings,
      blinds: { ...this.blinds },
      venue: this.venue,
      hostId: this.absentHostId ?? this.hostId,
      started: this.started,
      paused: this.pausedAt !== null,
      button: this.button,
      handNumber: this.handNumber,
      seats: this.seats.map((o) =>
        // Whoever only missed their turns is back as soon as they connect again.
        o && !o.leaving
          ? {
              id: o.id, name: o.name, kind: o.kind, level: o.level, stack: o.stack, away: o.away && o.missedTurns === 0,
              ...(o.kind === 'human' && { look: { ...o.look } }),
            }
          : null,
      ),
      gone: Object.fromEntries([...this.gone, ...this.waiting.map((o) => [o.id, o.stack] as const)]),
    };
  }

  close(): void {
    this.closed = true;
    this.next = null;
    this.schedule();
    this.watchHost();
  }

  private save(): void {
    if (!this.closed) this.hooks.save(this.snapshot());
  }

  private requireHost(userId: string): void {
    if (userId !== this.hostId) throw new TableError(problems.host);
  }

  private find(id: string): Occupant | undefined {
    return [...this.seats, ...this.waiting].find((o) => o?.id === id) ?? undefined;
  }

  private freeSeat(): number | null {
    return SEATING_ORDER.find((seat) => !this.seats[seat]) ?? null;
  }

  private person(user: User): Occupant {
    return {
      id: user.id, name: user.username, kind: 'human', level: null, look: lookOf(user.id, user.look), stack: this.settings.startingChips,
      away: false, missedTurns: 0, leaving: false,
    };
  }

  /** @param wanted Who it should be. If they already sit here, somebody else comes. */
  private bot(level: BotLevel, wanted?: BotName): Occupant {
    const seated = this.seats.flatMap((o) => (o?.kind === 'bot' ? [o.name as BotName] : []));
    const free = BOT_NAMES.filter((name) => !seated.includes(name));
    // A bot that lost and was sent away should not seem to walk back in with new chips.
    const strangers = free.filter((name) => !this.gone.has(`bot:${name}`));
    const name = wanted && free.includes(wanted) ? wanted : nextBot(strangers.length > 0 ? strangers : free, seated, this.hooks.randomInt);
    return {
      id: `bot:${name}`, name, kind: 'bot', level, look: botLook(name),
      stack: this.settings.startingChips, away: false, missedTurns: 0, leaving: false,
    };
  }
}
