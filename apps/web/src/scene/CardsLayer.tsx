import { byLeftOf, type Card, type Suit, suitOf } from '@poker/engine';
import type { TableView } from '@poker/protocol';
import type { Back } from '@poker/protocol/collection';
import { dealGap, dealStart, PACE } from '@poker/protocol/pace';
import { AnimatePresence, motion, type Transition, useIsPresent } from 'motion/react';
import { type CSSProperties, memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isBeingDealt, isBetweenGames } from '../lib/story.ts';
import { CardBack, CardFace } from './Card.tsx';
import { CARD_RATIO, type Layout, type Point, relativeSeat } from './layout.ts';
import { type Drama, impactOf, ownCardOpens, useLater } from './rhythm.ts';

/** Where a sound comes from is given as a share of the width of the picture. */
export type CardSound = (kind: 'deal' | 'flip' | 'fold' | 'gather' | 'turnLift' | 'turnLand' | 'lift' | 'liftLong' | 'slam' | 'boom' | 'quake', delay: number, from: number) => void;

interface Item {
  key: string;
  hand: number;
  card: Card | null;
  at: Point;
  back: Back;
  /** Size of the card once it can be read. */
  width: number;
  /** Cards that nobody may see are drawn smaller. */
  scale: number;
  turn: number;
  /** Seconds before the card leaves the deck. */
  delay: number;
  /** Seconds before the card is turned over, counted from the same moment as the delay. Null if it stays face down. */
  opens: number | null;
  /** Seconds before someone turns over their cards at the end. */
  shows: number;
  /** The last two board cards put on a show instead of just being dealt. */
  drama: Drama | null;
  look: 'plain' | 'best' | 'dim';
  /** Seconds before the look changes. The winning cards only light up when the winner is called. */
  lights: number;
  mine: boolean;
  z: number;
  /** Place in the order in which the dealer picks up the cards after the hand. */
  sweep: number;
}

interface Props {
  view: TableView;
  layout: Layout;
  still: boolean;
  sound: CardSound;
  /** One of the last two board cards leaves the deck. */
  onDrama: (drama: Drama, suit: Suit, runout: boolean) => void;
}

/** All cards on the table, dealt from the deck, turned over in place and picked up again at the end. */
export const CardsLayer = memo(function CardsLayer({ view, layout, still, sound, onDrama }: Props) {
  const items = cardItems(view, layout);
  const fresh = useFreshKeys(items, view);
  useCardSounds(items, fresh, layout.width, sound);

  const star = items.findLast((item) => item.drama && fresh.has(item.key));
  const { key: starKey, drama } = star ?? { key: undefined, drama: null };
  const suit = star?.card ? suitOf(star.card) : 'spades';
  const runout = view.hand?.runout === true;
  const performed = useRef<string>(undefined);
  // Before the first paint, or the card would lie open on the table for one frame.
  useLayoutEffect(() => {
    if (performed.current === starKey) return;
    performed.current = starKey;
    if (!drama) return;
    const impact = still ? 0 : impactOf(drama, runout);
    if (!still) {
      sound(drama === 'turn' ? 'turnLift' : runout ? 'liftLong' : 'lift', 0, 0.5);
      onDrama(drama, suit, runout);
    }
    sound(drama === 'turn' ? 'turnLand' : 'slam', impact, 0.5);
    // No wind if nobody can see what it moves.
    if (drama === 'river' && !still) sound(runout ? 'quake' : 'boom', impact, 0.5);
  }, [starKey, drama, suit, runout, still, sound, onDrama]);

  const number = view.hand?.number;
  return (
    <div className="cards-layer">
      {!isBetweenGames(view) && !layout.deck.hidden && <Deck layout={layout} shuffling={view.hand?.number === 1 && !still && isBeingDealt(view.hand, view.seats)} />}
      <AnimatePresence custom={number}>
        {items.map((item) => (
          <TableCard key={item.key} item={item} layout={layout} dealt={fresh.has(item.key)} still={still} />
        ))}
      </AnimatePresence>
    </div>
  );
});

/** The rest of the cards beside the board. Before the first hand it is shuffled in front of everyone. */
const Deck = memo(function Deck({ layout, shuffling }: { layout: Layout; shuffling: boolean }) {
  const { x, y, width } = layout.deck;
  return (
    <div className="deck" data-shuffling={shuffling || undefined} style={{ left: x - width / 2, top: y - (width * CARD_RATIO) / 2, width, height: width * CARD_RATIO, fontSize: width }}>
      <div><CardBack /></div>
      <div><CardBack /></div>
    </div>
  );
});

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

/** Seconds into each recording at which the card can be heard touching the felt. */
const LANDS = { deal: 0.42, flip: 0.3 };
/** The same moments in the picture, as shares of the whole movement. */
const dealSound = (delay: number): number => delay + PACE.glide * 0.88 - LANDS.deal;
const flipSound = (opens: number): number => opens + PACE.flip * 0.8 - LANDS.flip;

/** One sound for every card that is dealt, turned over or thrown away. */
function useCardSounds(items: Item[], fresh: ReadonlySet<string>, width: number, sound: CardSound): void {
  const known = useRef(new Map<string, { card: Card | null; hand: number }>());
  useEffect(() => {
    const last = known.current;
    const now = new Map(items.map((item) => [item.key, { card: item.card, hand: item.hand }]));
    const shown = new Set<number>();
    for (const item of items) {
      if (item.drama) continue;
      const from = item.at.x / width;
      const before = last.get(item.key);
      if (!before) {
        if (!fresh.has(item.key)) continue;
        sound('deal', dealSound(item.delay), from);
        if (item.opens !== null) sound('flip', flipSound(item.opens), from);
      } else if (before.card === null && item.card !== null && !shown.has(item.shows)) {
        // Two cards that are turned over together make one sound.
        shown.add(item.shows);
        sound('flip', flipSound(item.shows), from);
      }
    }
    const gone = [...last].filter(([key]) => !now.has(key)).map(([, card]) => card.hand);
    const current = items[0]?.hand;
    if (gone.some((hand) => hand !== current)) sound('gather', 0, 0.36);
    else if (gone.length > 0) sound('fold', 0, 0.4);
    known.current = now;
  });
}

function cardItems(view: TableView, layout: Layout): Item[] {
  const { hand, you } = view;
  if (!hand) return [];
  const items: Item[] = [];
  const order = byLeftOf(view.seats.flatMap((s) => (s?.hand ? [s] : [])), hand.button).map((s) => s.seat);
  const shows = order.filter((seat) => seat !== you.seat && view.seats[seat]?.hand?.cards.some((card) => card !== null));

  const winners = new Set(hand.result?.payouts.map((p) => p.seat));
  const best = new Set(hand.result?.shown.filter((s) => winners.has(s.seat)).flatMap((s) => s.best));
  const look = (card: Card | null): Item['look'] => (best.size === 0 || card === null ? 'plain' : best.has(card) ? 'best' : 'dim');

  for (const seat of view.seats) {
    if (!seat?.hand) continue;
    const at = relativeSeat(seat.seat, you.seat);
    const place = layout.places[at];
    if (!place) continue;
    const mine = seat.seat === you.seat;
    const turn = order.indexOf(seat.seat);
    const { folded, cards } = seat.hand;
    // Someone may turn over only one of the two. The other one then lies next to it, still face down.
    const raised = cards.some((card) => card !== null);
    cards.forEach((card, i) => {
      const open = card !== null;
      const spot = raised ? place.shown : place.cards;
      const offset = (i - 0.5) * spot.width * (mine ? 1.06 : raised ? 0.72 : 0.46);
      const bared = mine && hand.bared.includes(i);
      items.push({
        key: `${hand.number}-${seat.seat}-${i}`,
        hand: hand.number,
        card,
        back: seat.back,
        at: { x: spot.x + offset, y: spot.y + (mine && folded ? 16 * layout.unit : 0) },
        width: place.shown.width,
        scale: spot.width / place.shown.width,
        turn: mine ? (i ? 3 : -3) : place.cards.turn + (i ? 7 : -7),
        delay: dealStart(hand.number === 1) + (turn + i * order.length) * dealGap(order.length),
        opens: mine ? ownCardOpens(hand, order.length, i) : null,
        shows: 0.15 + Math.min(shows.indexOf(seat.seat), 4) * PACE.showGap,
        drama: null,
        look: mine && folded ? 'dim' : bared ? 'best' : look(card),
        lights: folded || bared ? 0 : PACE.callWinner,
        mine,
        // On a phone, cards that are shown can overlap. Those of a winner lie on top.
        z: (mine ? 30 : !open ? 10 : winners.has(seat.seat) ? 23 : 20) + i,
        sweep: 5 + turn * 2 + i,
      });
    });
  }

  hand.board.forEach((card, i) => {
    const spot = layout.board[i];
    if (!spot) return;
    items.push({
      key: `${hand.number}-board-${i}`,
      hand: hand.number,
      card,
      back: 'scene',
      at: spot,
      width: spot.width,
      scale: 1,
      turn: 0,
      delay: i * PACE.flopGap,
      opens: PACE.flopTurn + i * PACE.flopGap,
      shows: 0,
      drama: i === 3 ? 'turn' : i === 4 ? 'river' : null,
      look: look(card),
      lights: PACE.callWinner,
      mine: false,
      // The last two pass over everything else on their way down.
      z: i < 3 ? 5 : 37 + i,
      sweep: i,
    });
  });
  return items;
}

/** Leaves the deck quickly and comes to rest slowly, like a card that slides over felt. */
const DEAL: Transition = { duration: PACE.glide, ease: [0.16, 0.68, 0.28, 1] };
const GLIDE: Transition = { type: 'spring', stiffness: 120, damping: 22 };
const TURN: Transition = { duration: PACE.flip, ease: [0.45, 0.05, 0.25, 1] };
const NONE: Transition = { duration: 0 };
/** Trails behind the last card when it is smashed down. */
const GHOSTS = [0, 1, 2];

interface TableCardProps {
  item: Item;
  layout: Layout;
  dealt: boolean;
  still: boolean;
}

function TableCard({ item, layout, dealt: isNew, still }: TableCardProps) {
  const { card, at, width, scale, turn, delay, opens, shows, drama, mine, z, sweep } = item;
  const present = useIsPresent();
  // These have their own way onto the table, see drama.ts.
  const dealt = isNew && !drama;
  // Cards arrive face down. This remembers when it is time to turn them over.
  const [ready, setReady] = useState(!dealt);
  const wait = opens ?? delay + PACE.glide;
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setReady(true), wait * 1000);
    return () => clearTimeout(timer);
  }, [ready, wait]);
  const look = useLater(item.look, item.lights);

  const open = card !== null && ready && present;
  const height = width * CARD_RATIO;
  const position = { x: at.x - width / 2, y: at.y - height / 2 - (look === 'best' ? 9 * layout.unit : 0), rotate: turn, scale };
  const deck = { x: layout.deck.x - width / 2, y: layout.deck.y - height / 2, scale: layout.deck.width / width };
  const revealed = card !== null && !mine && opens === null;

  return (
    <motion.div
      className="table-card"
      data-look={look}
      data-mine={mine || undefined}
      data-drama={drama ?? undefined}
      style={{ width, height, zIndex: z, '--card': `${width}px`, '--above': `${at.y}px` } as CSSProperties}
      initial={dealt ? { ...(still ? position : { ...deck, rotate: turn - 180 }), opacity: 0 } : { ...position, opacity: 1 }}
      animate={{ ...position, opacity: 1 }}
      variants={{
        // Gets the number of the hand that is on the table by now.
        gone: (number: number | undefined) => {
          if (still) return { opacity: 0, transition: NONE };
          // A folded card is thrown in right away. After the hand, the dealer turns everything over and picks it up.
          const [start, duration] = number === item.hand ? [(sweep % 2) * 0.07, 0.75] : [0.3 + sweep * 0.018, 0.55];
          return {
            ...deck, rotate: turn > 0 ? 180 : -180, opacity: 0,
            transition: { delay: start, duration, ease: [0.5, 0, 0.25, 1], opacity: { delay: start + duration - 0.12, duration: 0.12 } },
          };
        },
      }}
      exit="gone"
      transition={still ? { ...NONE, delay: ready ? 0 : delay } : !ready ? { ...DEAL, delay, opacity: { duration: 0.05, delay } } : revealed ? { ...GLIDE, delay: shows } : GLIDE}
    >
      {drama && (
        <div className="card-lights" aria-hidden>
          <div className="card-dark" />
          {drama === 'turn' && <div className="card-beam" />}
          <div className="card-aura" />
          {drama === 'river' && GHOSTS.map((i) => <div key={i} className="card-ghost"><CardBack /></div>)}
          <div className="card-held">
            <div className="card-side">{card !== null && <CardFace card={card} />}{drama === 'turn' && <div className="card-sheen" />}</div>
            <div className="card-side card-reverse"><CardBack /></div>
          </div>
        </div>
      )}
      <div className="card-throw">
        <motion.div
          className="card-turner"
          initial={false}
          animate={{ rotateY: open ? 0 : 180 }}
          transition={still ? NONE : !present ? { ...TURN, duration: 0.4 } : revealed ? { ...TURN, delay: shows } : TURN}
        >
          <div className="card-side">{card !== null && <CardFace card={card} />}</div>
          <div className="card-side card-reverse"><CardBack back={item.back} /></div>
        </motion.div>
      </div>
    </motion.div>
  );
}
