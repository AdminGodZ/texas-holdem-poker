import type { HandView, SeatView, TableView } from '@poker/protocol';
import { AnimatePresence, motion } from 'motion/react';
import { type CSSProperties, useEffect, useState } from 'react';
import { holdingText, shownText } from '../i18n/cards.ts';
import { useText, reactionText } from '../i18n/index.ts';
import type { ShownReaction } from '../lib/connection.ts';
import { belowBet } from '../scene/chips.ts';
import { type Layout, relativeSeat } from '../scene/layout.ts';
import { Portrait } from '../scene/Portrait.tsx';

/** Your own tag sits at your cards instead of on a figure. */
export const myTagTop = (layout: Layout): number => {
  if (!layout.portrait) return layout.places[0]!.tag.y;
  const cards = (layout.places[0]!).cards;
  return cards.y + cards.width * 0.7 + 10 * layout.unit;
};

/** Names, chips, moves and turn clocks of everyone at the table, plus the pot. */
export function Tags({ view, layout, reactions }: { view: TableView; layout: Layout; reactions: ShownReaction[] }) {
  const t = useText();
  const { hand, you } = view;
  return (
    <div className="tags" data-portrait={layout.portrait || undefined} style={{ '--unit': layout.unit } as CSSProperties}>
      {hand && !hand.result && hand.pot > 0 && (
        <div className="pot" style={{ left: layout.pot.x, top: layout.pot.y }} data-chips={hand.collected > 0 || undefined}>
          <span>{t.pot}</span> <strong>{t.chips(hand.pot)}</strong>
          {hand.sidePots.length > 1 && <small>{hand.sidePots.map((amount, i) => `${i ? t.side : t.main} ${t.chips(amount)}`).join(', ')}</small>}
        </div>
      )}
      {!layout.portrait && !hand?.result && view.seats.map((seat) => {
        const place = seat && layout.places[relativeSeat(seat.seat, you.seat)];
        if (!place || !seat.hand?.bet) return null;
        const at = belowBet(seat.hand.bet, place.bet, layout.chip);
        return <span key={seat.seat} className="bet" style={{ left: at.x, top: at.y }}>{t.chips(seat.hand.bet)}</span>;
      })}
      {view.seats.map((seat) => {
        const place = seat && layout.places[relativeSeat(seat.seat, you.seat)];
        if (!seat || !place) return null;
        const mine = seat.seat === you.seat;
        const bottom = seat.seat === (you.seat ?? 0);
        const at = bottom ? { x: layout.width / 2, y: myTagTop(layout) } : place.tag;
        const reaction = reactions.find((r) => r.seat === seat.seat);
        return (
          <div key={`${seat.seat}-${seat.name}`} className="tag-place" data-bottom={bottom || undefined} style={{ left: at.x, top: at.y }}>
            <Tag seat={seat} hand={hand} mine={mine} amounts={layout.portrait} holding={mine ? holdingText(view, t.lang) : null} />
            <AnimatePresence>
              {reaction && (
                <motion.div
                  key={reaction.id}
                  className="reaction"
                  data-words={reaction.reaction.length > 3 || undefined}
                  style={bottom ? { bottom: place.cards.width * 1.48 } : { bottom: (at.y < layout.height * .28 ? 48 : 105) * layout.unit, left: at.y < layout.height * .28 ? 124 * layout.unit : 0 }}
                  initial={{ opacity: 0, scale: 0.3, y: 30, x: '-50%' }}
                  animate={{ opacity: 1, scale: 1, y: 0, x: '-50%', transition: { type: 'spring', stiffness: 420, damping: 17 } }}
                  exit={{ opacity: 0, y: -34, x: '-50%', transition: { duration: 0.4 } }}
                >
                  {reactionText(reaction.reaction, t)}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

/** `amounts` adds what a move cost. Without it, the number is written next to the chips on the table. */
function Tag({ seat, hand, mine, amounts, holding }: { seat: SeatView; hand: HandView | null; mine: boolean; amounts: boolean; holding: string | null }) {
  const t = useText();
  const won = hand?.result?.payouts.find((p) => p.seat === seat.seat)?.amount;
  const acting = hand?.toAct === seat.seat && hand.turn;
  const last = seat.hand?.lastAction;
  const shown = hand?.result?.shown.find((s) => s.seat === seat.seat);
  const shownHand = shown && shownText(shown, t.lang);
  const status = !seat.connected ? t.disconnected : seat.away ? t.away : seat.stack === 0 && !seat.hand ? t.empty : null;

  return (
    <div
      className="tag"
      data-mine={mine || undefined}
      data-acting={acting ? true : undefined}
      data-out={seat.hand?.folded || status ? true : undefined}
      data-won={won !== undefined || undefined}
    >
      {(!mine || !hand) && <Portrait seat={seat.seat} />}
      {acting && mine ? (
        <span className="move" data-tone="turn">{t.turn} <Seconds key={acting.id} remaining={acting.remainingMs} /></span>
      ) : won !== undefined ? (
        <span className="move" data-tone="won">+{t.chips(won)}</span>
      ) : last && !hand?.result && !(acting && !last.label.endsWith('blind')) ? (
        <span className="move" data-tone={last.label}>
          {last.label === 'raise' && !amounts ? t.raised : t.moves[last.label]}
          {amounts && last.amount > 0 && last.label !== 'all in' && ` ${t.chips(last.amount)}`}
        </span>
      ) : null}
      <span className="tag-name" title={seat.name}>{mine ? t.you : seat.name}</span>
      <strong className="tag-stack">{t.chips(seat.stack)}</strong>
      {status && !mine ? <span className="tag-note">{status}</span> : (shownHand ?? holding) && <span className="tag-note">{shownHand ?? holding}</span>}
      {acting && <Clock key={acting.id} remaining={acting.remainingMs} total={acting.totalMs} />}
    </div>
  );
}

/** Recompute from a deadline, including after a background tab stops receiving timers. */
function Seconds({ remaining }: { remaining: number }) {
  const [seconds, setSeconds] = useState(() => Math.ceil(remaining / 1000));
  useEffect(() => {
    const end = performance.now() + remaining;
    const tick = setInterval(() => {
      const left = Math.max(0, Math.ceil((end - performance.now()) / 1000));
      setSeconds(left);
      if (left === 0) clearInterval(tick);
    }, 250);
    return () => clearInterval(tick);
  }, [remaining]);
  return <b data-low={seconds <= 5 || undefined}>{seconds}s</b>;
}

/** A bar that runs out. It starts where the server's clock was when this turn first showed up. */
export function Clock({ remaining, total }: { remaining: number; total: number }) {
  const [start] = useState({ remaining, total });
  return (
    <span
      className="clock"
      style={{ animationDuration: `${start.total}ms`, animationDelay: `${start.remaining - start.total}ms` }}
      aria-hidden
    />
  );
}
