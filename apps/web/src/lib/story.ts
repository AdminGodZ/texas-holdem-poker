import type { Card, HandResult } from '@poker/engine';
import type { HandView, SeatView, TableView } from '@poker/protocol';
import type { Mask } from '@poker/protocol/collection';
import { cardText, heldText, shownText } from '../i18n/cards.ts';
import type { Text } from '../i18n/index.ts';

/** A title across the table for the moments that matter. */
export interface Caption {
  key: string;
  text: string;
  detail?: string | undefined;
  /** The detail is about cards that are only being turned over now. */
  late?: boolean | undefined;
  /** Who just lost everything. */
  out?: string | undefined;
  tone: 'win' | 'allIn';
  /** Whose moment it is. The words take on their colours. */
  mask?: Mask | undefined;
}

/** Before the first hand and after the last one, the table is clear and everybody sits around it, you as well. */
export const isBetweenGames = ({ phase }: TableView): boolean => phase === 'lobby' || phase === 'over';

/** The player who has won the whole game, because nobody else has any chips. */
export function championOf({ phase, seats }: TableView): SeatView | null {
  const left = phase === 'over' ? seats.filter((seat) => seat && seat.stack > 0) : [];
  return left.length === 1 ? left[0]! : null;
}

/** The hand that just ended was the last one. Nobody is left to play against, or only bots are. */
export const isDecided = ({ hand, seats }: TableView): boolean => {
  if (!hand?.result) return false;
  const left = seats.filter((seat) => seat && seat.stack > 0);
  return left.length < 2 || left.every((seat) => seat!.kind === 'bot');
};

export type StoryEvent =
  | { kind: 'hand'; number: number }
  | { kind: 'street' }
  | { kind: 'action'; seat: SeatView; mine: boolean }
  | { kind: 'myTurn' }
  | { kind: 'riverSoon' }
  | { kind: 'result'; result: HandResult; iPlayed: boolean; myPayout: number }
  /** The winner turns over cards that nobody had to see. */
  | { kind: 'bared'; seat: SeatView; mine: boolean; cards: Card[] };

/** Cards are being dealt right now and nobody has acted yet. */
export const isBeingDealt = (hand: HandView, seats: TableView['seats']): boolean =>
  hand.street === 'preflop' && !hand.turn && !hand.result && !hand.runout &&
  seats.every((seat) => !seat?.hand?.lastAction || seat.hand.lastAction.label.endsWith('blind') || seat.hand.lastAction.label === 'all in');

const actionKey = (seat: SeatView | null | undefined): string => {
  const action = seat?.hand?.lastAction;
  return action ? `${action.label}:${action.amount}` : '';
};

/** Compares two views of a table and lists what happened in between, in order. */
export function eventsBetween(before: TableView | null, now: TableView): StoryEvent[] {
  const { hand, you } = now;
  if (!hand) return [];
  const events: StoryEvent[] = [];
  const newHand = before?.hand?.number !== hand.number;
  if (newHand && (before || isBeingDealt(hand, now.seats))) events.push({ kind: 'hand', number: hand.number });

  if (before?.hand && !newHand) {
    if (before.hand.board.length !== hand.board.length) events.push({ kind: 'street' });
    for (const seat of now.seats) {
      const label = seat?.hand?.lastAction?.label;
      if (!seat || !label || label.endsWith('blind') || actionKey(seat) === actionKey(before.seats[seat.seat])) continue;
      events.push({ kind: 'action', seat, mine: seat.seat === you.seat });
    }
  }
  if (you.legal && (newHand || before.hand?.turn?.id !== hand.turn?.id)) events.push({ kind: 'myTurn' });

  const awaitsRiver = (h: HandView | null | undefined) => Boolean(h?.runout && h.street === 'turn' && !h.result);
  if (awaitsRiver(hand) && (newHand || !awaitsRiver(before.hand))) events.push({ kind: 'riverSoon' });

  if (hand.result && before && (newHand || !before.hand?.result)) {
    const me = you.seat === null ? null : now.seats[you.seat];
    events.push({
      kind: 'result',
      result: hand.result,
      iPlayed: Boolean(me?.hand && !me.hand.folded),
      myPayout: hand.result.payouts.find((p) => p.seat === you.seat)?.amount ?? 0,
    });
  }
  const known = newHand ? [] : (before.hand?.bared ?? []);
  const winner = before && now.seats[hand.result?.payouts[0]?.seat ?? -1];
  if (winner && hand.bared.length > known.length) {
    const cards = hand.bared.filter((i) => !known.includes(i)).flatMap((i) => winner.hand?.cards[i] ?? []);
    events.push({ kind: 'bared', seat: winner, mine: winner.seat === you.seat, cards });
  }
  return events;
}

/** The event in words, for the title on the table and for screen readers. */
export function describe(event: StoryEvent, view: TableView, t: Text): Omit<Caption, 'key' | 'tone'> | null {
  if (event.kind === 'action') {
    const { label, amount } = event.seat.hand?.lastAction ?? { label: 'check', amount: 0 };
    const who = event.mine ? t.you : event.seat.name;
    if (label === 'small blind' || label === 'big blind') return null;
    return { text: `${who} ${t.action(event.mine, t.chips(amount))[label]}`, mask: event.seat.mask };
  }
  if (event.kind === 'result') {
    const { payouts, shown } = event.result;
    const mine = (seat: number) => seat === view.you.seat;
    const nameOf = (seat: number) => (mine(seat) ? t.you : (view.seats[seat]?.name ?? t.someone));
    const best = payouts.toSorted((a, b) => Number(mine(b.seat)) - Number(mine(a.seat)) || b.amount - a.amount);
    // With side pots the biggest winner leads, even if you picked up a smaller one.
    if (best.length > 1 && new Set(best.map((p) => p.amount)).size > 1) best.sort((a, b) => b.amount - a.amount);
    const [first, second] = best;
    if (!first) return null;
    const winner = shown.find((s) => s.seat === first.seat);
    // You know what you had. The others learn it when you turn over both cards.
    const bared = view.hand?.bared.length === 2 && !mine(first.seat) ? view.seats[first.seat]?.hand?.cards : undefined;
    const [a, b] = bared ?? [];
    const late = a != null && b != null;
    const detail = late ? heldText([a, b], view.hand!.board, t.lang) : winner && shownText(winner, t.lang);
    const lost = view.seats.filter((seat) => seat?.hand && seat.stack === 0) as SeatView[];
    const others = lost.filter((seat) => !mine(seat.seat));
    const out = lost.length ? t.knockedOut(others.map((seat) => seat.name), others.length < lost.length) : undefined;
    const even = second && first.amount - second.amount <= payouts.length;
    if (even && best.length === 2) {
      const other = (seat: number) => mine(seat) ? null : nameOf(seat);
      return { text: t.splitTwo(other(first.seat), other(second.seat)), detail, out };
    }
    if (even) return { text: t.splitMany(best.length), detail, out };
    return { text: t.win(nameOf(first.seat), mine(first.seat), t.chips(first.amount)), detail, late, out, mask: view.seats[first.seat]?.mask };
  }
  if (event.kind === 'bared') return { text: t.shows(event.mine ? t.you : event.seat.name, event.mine, event.cards.map((card) => cardText(card, t.lang).name)) };
  if (event.kind === 'myTurn') return { text: t.yourMove };
  return null;
}

export interface CaptionEvent {
  key: string;
  tone: Caption['tone'];
  event: StoryEvent;
}

/** Keep events untranslated until render, so changing language never has to rejoin a table. */
export function captionAfter(events: readonly StoryEvent[], view: TableView): CaptionEvent | null | undefined {
  let caption: CaptionEvent | null | undefined;
  for (const event of events) {
    const key = `${view.hand?.number}-${event.kind}`;
    if (event.kind === 'hand') caption = null;
    else if (event.kind === 'action' && event.seat.hand?.lastAction?.label === 'all in') {
      caption = { key: `${key}-${event.seat.seat}`, tone: 'allIn', event };
    } else if (event.kind === 'result') {
      caption = { key, tone: 'win', event };
    }
  }
  return caption;
}
