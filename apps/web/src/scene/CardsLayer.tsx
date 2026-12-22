import type { Card } from '@poker/engine';
import type { TableView } from '@poker/protocol';
import { AnimatePresence, motion, type Transition } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { isBeingDealt } from '../lib/story.ts';
import { CardBack, CardFace } from './Card.tsx';
import { CARD_RATIO, type Layout, type Point, relativeSeat } from './layout.ts';

export type CardSound = (kind: 'deal' | 'flip' | 'fold', delay: number) => void;

interface Item {
  key: string;
  card: Card | null;
  at: Point;
  width: number;
  turn: number;
  /** Seconds before the card leaves the deck. */
  delay: number;
  /** Seconds before a board card is turned over, counted from when it leaves the deck. */
  turnOver: number | null;
  look: 'plain' | 'best' | 'dim';
  mine: boolean;
  z: number;
}

const DEAL_GAP = 0.075;
const DEAL_START = 0.35;
/** The first hand waits for the camera and the shuffle. */
const FIRST_DEAL_START = 1.9;

/** All cards on the table, dealt from the deck, turned over in place and swept away when folded. */
export function CardsLayer({ view, layout, still, sound }: { view: TableView; layout: Layout; still: boolean; sound: CardSound }) {
  const items = cardItems(view, layout);
  const fresh = useFreshKeys(items, view);
  useCardSounds(items, fresh, sound);

  return (
    <div className="cards-layer">
      <AnimatePresence>
        {items.map((item) => (
          <TableCard key={item.key} item={item} layout={layout} dealt={fresh.has(item.key) && !still} still={still} />
        ))}
      </AnimatePresence>
    </div>
  );
}

interface Seen {
  view: TableView;
  keys: ReadonlySet<string>;
  /** Cards that arrived while someone was watching. They fly in from the deck. */
  fresh: ReadonlySet<string>;
}

/**
 * Finds cards that just appeared. Cards that are already there when someone joins a table are not
 * dealt again, unless they are being dealt at that very moment.
 */
function look(before: Seen | null, view: TableView, items: Item[]): Seen {
  const keys = new Set(items.map((item) => item.key));
  const known = before?.view.id === view.id ? before : null;
  const watched = known !== null || (view.hand !== null && isBeingDealt(view.hand, view.seats));
  const fresh = new Set([...keys].filter((key) => watched && (!known?.keys.has(key) || known.fresh.has(key))));
  return { view, keys, fresh };
}

function useFreshKeys(items: Item[], view: TableView): ReadonlySet<string> {
  const [seen, setSeen] = useState(() => look(null, view, items));
  if (seen.view === view) return seen.fresh;
  const next = look(seen, view, items);
  setSeen(next);
  return next.fresh;
}

/** One sound for every card that is dealt, turned over or thrown away. */
function useCardSounds(items: Item[], fresh: ReadonlySet<string>, sound: CardSound): void {
  const known = useRef(new Map<string, Card | null>());
  useEffect(() => {
    const last = known.current;
    let flips = 0;
    for (const item of items) {
      if (!last.has(item.key)) {
        if (!fresh.has(item.key)) continue;
        sound('deal', item.delay);
        if (item.turnOver !== null) sound('flip', item.delay + item.turnOver);
        else if (item.mine) sound('flip', item.delay + 0.4);
      } else if (last.get(item.key) === null && item.card !== null && flips++ < 3) {
        sound('flip', 0.1 + flips * 0.12);
      }
    }
    const now = new Map(items.map((item) => [item.key, item.card]));
    const hand = items[0]?.key.split('-')[0];
    if ([...last.keys()].some((key) => !now.has(key) && key.split('-')[0] === hand)) sound('fold', 0);
    known.current = now;
  });
}

function cardItems(view: TableView, layout: Layout): Item[] {
  const { hand, you } = view;
  if (!hand) return [];
  const items: Item[] = [];
  const dealt = view.seats.flatMap((s) => (s?.hand ? [s.seat] : []));
  const order = [...dealt.filter((s) => s > hand.button), ...dealt.filter((s) => s <= hand.button)];

  const winners = new Set(hand.result?.payouts.map((p) => p.seat));
  const best = new Set(hand.result?.shown.filter((s) => winners.has(s.seat)).flatMap((s) => s.best));
  const look = (card: Card | null): Item['look'] => (best.size === 0 || card === null ? 'plain' : best.has(card) ? 'best' : 'dim');

  for (const seat of view.seats) {
    if (!seat?.hand) continue;
    const at = relativeSeat(seat.seat, you.seat);
    const place = layout.places[at];
    if (!place) continue;
    const mine = seat.seat === you.seat;
    const { folded, cards } = seat.hand;
    cards.forEach((card, i) => {
      const open = card !== null;
      const spot = open ? place.shown : place.cards;
      const offset = (i - 0.5) * spot.width * (mine ? 1.06 : open ? 0.72 : 0.46);
      items.push({
        key: `${hand.number}-${seat.seat}-${i}`,
        card,
        at: { x: spot.x + offset, y: spot.y + (mine && folded ? 16 * layout.unit : 0) },
        width: spot.width,
        turn: mine ? (i ? 3 : -3) : place.cards.turn + (i ? 7 : -7),
        delay: (hand.number === 1 ? FIRST_DEAL_START : DEAL_START) + (order.indexOf(seat.seat) + i * order.length) * DEAL_GAP,
        turnOver: null,
        look: mine && folded ? 'dim' : look(card),
        mine,
        z: mine ? 30 + i : open ? 20 + i : 10 + i,
      });
    });
  }

  const slowRiver = hand.runout && hand.street === 'river';
  hand.board.forEach((card, i) => {
    const spot = layout.board[i];
    if (!spot) return;
    items.push({
      key: `${hand.number}-board-${i}`,
      card,
      at: spot,
      width: spot.width,
      turn: 0,
      delay: i < 3 ? i * 0.12 : 0,
      turnOver: i === 4 && slowRiver ? 1.05 : i < 3 ? 0.5 + i * 0.05 : 0.42,
      look: look(card),
      mine: false,
      z: 5,
    });
  });
  return items;
}

const GLIDE: Transition = { type: 'spring', stiffness: 210, damping: 27, mass: 0.9 };

function TableCard({ item, layout, dealt, still }: { item: Item; layout: Layout; dealt: boolean; still: boolean }) {
  const { card, at, width, turn, delay, turnOver, look, mine, z } = item;
  // Cards arrive face down. This remembers when it is time to turn them over.
  const [arrived, setArrived] = useState(!dealt);
  const waits = turnOver ?? (mine ? 0.4 : 0);
  useEffect(() => {
    if (arrived) return;
    const timer = setTimeout(() => setArrived(true), (delay + waits) * 1000);
    return () => clearTimeout(timer);
  }, [arrived, delay, waits]);

  const open = card !== null && arrived;
  const slow = turnOver !== null && turnOver > 1;
  const height = width * CARD_RATIO;
  const position = { x: at.x - width / 2, y: at.y - height / 2 - (look === 'best' ? 9 * layout.unit : 0), rotate: turn };
  const from = { x: layout.deck.x - width / 2, y: layout.deck.y - height / 2 };

  return (
    <motion.div
      className="table-card"
      data-look={look}
      data-mine={mine || undefined}
      style={{ width, height, zIndex: z }}
      initial={dealt ? { ...from, rotate: turn - 160, scale: 0.6, opacity: 0 } : { ...position, opacity: 1, scale: 1 }}
      animate={{ ...position, opacity: 1, scale: 1 }}
      exit={still ? { opacity: 0 } : { x: layout.muck.x - width / 2, y: layout.muck.y - height / 2, rotate: turn + 130, scale: 0.4, opacity: 0, transition: { duration: 0.42, ease: [0.5, 0, 0.8, 0.6] } }}
      transition={still ? { duration: 0 } : arrived ? GLIDE : { ...GLIDE, delay, opacity: { duration: 0.08, delay } }}
    >
      <motion.div
        className="card-turner"
        initial={false}
        animate={{ rotateY: open ? 0 : 180, scale: open || !slow ? 1 : 1.16 }}
        transition={still ? { duration: 0 } : { duration: slow ? 0.85 : 0.42, ease: [0.3, 0.1, 0.2, 1] }}
      >
        <div className="card-side">{card !== null && <CardFace card={card} />}</div>
        <div className="card-side card-reverse"><CardBack /></div>
      </motion.div>
    </motion.div>
  );
}
