import type { HandView, SeatView, TableView } from '@poker/protocol';
import { PACE } from '@poker/protocol/pace';
import { AnimatePresence, motion } from 'motion/react';
import { type CSSProperties, useEffect, useState } from 'react';
import { holdingText, shortText, shownText } from '../i18n/cards.ts';
import { useText, reactionText } from '../i18n/index.ts';
import { quipText } from '../i18n/quips.ts';
import type { Remark } from '../lib/connection.ts';
import { championOf, isBeingDealt, isBetweenGames } from '../lib/story.ts';
import { belowBet } from '../scene/chips.ts';
import { CARD_RATIO, type Layout, relativeSeat } from '../scene/layout.ts';
import { Portrait } from '../scene/Portrait.tsx';
import { boardSeen, ownCardsSeen, useLater } from '../scene/rhythm.ts';
import { Count } from './Count.tsx';

/** Your own tag is part of the panel along the bottom edge instead of sitting on a figure. */
export const myTagTop = ({ console, portrait, unit }: Layout): number => console.top + (portrait ? 9 * unit : 0);

/** Names, chips, moves and turn clocks of everyone at the table, plus the pot. */
export function Tags({ view, layout, remarks }: { view: TableView; layout: Layout; remarks: Remark[] }) {
  const t = useText();
  const { hand, you } = view;
  const apart = isBetweenGames(view);
  const shown = Boolean(hand?.result?.shown.length);
  return (
    <div className="tags" data-portrait={layout.portrait || undefined} style={{ '--unit': layout.unit, '--console': `${layout.console.width}px` } as CSSProperties}>
      {/* Reaches below the window, so no gap opens when the table shakes. */}
      {!apart && <div className="console" style={{ top: layout.console.top, height: layout.height - layout.console.top + 80 * layout.unit }} />}
      <AnimatePresence>
        {hand && !hand.result && hand.pot > 0 && (
          <motion.div
            key={hand.number} className="pot" style={{ left: layout.pot.x, top: layout.pot.y }} data-chips={hand.collected > 0 || undefined}
            initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.3, duration: 0.4 } }}
            exit={{ opacity: 0, transition: { delay: shown ? PACE.payWinner - 0.3 : 0.3, duration: 0.3 } }}
          >
            <span>{t.pot}</span> <strong><Count value={hand.pot} /></strong>
            {hand.sidePots.length > 1 && <small>{hand.sidePots.map((amount, i) => `${i ? t.side : t.main} ${t.chips(amount)}`).join(', ')}</small>}
          </motion.div>
        )}
      </AnimatePresence>
      {!layout.portrait && !hand?.result && view.seats.map((seat) => {
        const place = seat && layout.places[relativeSeat(seat.seat, you.seat)];
        if (!place || !seat.hand?.bet) return null;
        const at = belowBet(seat.hand.bet, place.bet, layout.chip);
        return <span key={`${seat.seat}-${seat.hand.bet}`} className="bet" style={{ left: at.x, top: at.y }}>{t.chips(seat.hand.bet)}</span>;
      })}
      {view.seats.map((seat, at) => {
        const place = layout.places[relativeSeat(at, you.seat)];
        if (!place) return null;
        if (!seat) {
          return view.phase === 'lobby' && <div key={at} className="open-seat" style={{ left: place.tag.x, top: place.tag.y }}><span>{t.openSeat}</span></div>;
        }
        const mine = seat.seat === you.seat;
        const bottom = !apart && seat.seat === (you.seat ?? 0);
        const spot = bottom ? { x: layout.width / 2, y: myTagTop(layout) } : place.tag;
        // At the top of a wide table there is only room beside the portrait. Narrow windows have no portraits.
        const beside = !layout.portrait && spot.y < layout.height * .28;
        const remark = remarks.find((r) => r.seat === seat.seat);
        const [across, up] = beside ? [124, 48] : [0, 105];
        // On phones, cards that are shown lie above the name, right where the words would be.
        const under = layout.portrait && !bottom && seat.hand?.cards.some((card) => card !== null);
        const words = remark && ('quip' in remark ? quipText(remark.quip, t.lang) : reactionText(remark.reaction, t));
        return (
          <div key={`${seat.seat}-${seat.name}`} className="tag-place" data-bottom={bottom || undefined} style={{ left: spot.x, top: spot.y, '--from-left': `${spot.x}px`, '--from-right': `${layout.width - spot.x}px` } as CSSProperties}>
            <Tag view={view} seat={seat} hand={hand} mine={mine} apart={apart} amounts={layout.portrait} />
            <AnimatePresence>
              {remark && (
                <motion.div
                  key={remark.id}
                  className="reaction"
                  data-words={words!.length > 3 || undefined}
                  data-beside={(beside && !bottom) || undefined}
                  style={bottom ? { bottom: place.cards.width * 1.48 } : under ? { top: 46 * layout.unit } : { bottom: (layout.portrait ? 6 : up) * layout.unit, left: across * layout.unit }}
                  initial={{ opacity: 0, scale: 0.3, y: 30, x: '-50%' }}
                  animate={{ opacity: 1, scale: 1, y: 0, x: '-50%', transition: { type: 'spring', stiffness: 260, damping: 17 } }}
                  exit={{ opacity: 0, y: -34, x: '-50%', transition: { duration: 0.6 } }}
                >
                  {words}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
      {hand && <Odds key={`odds-${hand.number}`} view={view} hand={hand} layout={layout} />}
    </div>
  );
}

/** Everyone's chances while the last cards come and nobody can bet any more. A new card is seen before it changes them. */
function Odds({ view, hand, layout }: { view: TableView; hand: HandView; layout: Layout }) {
  const t = useText();
  const now = view.seats.map((seat) => seat?.hand?.odds ?? '').join();
  // At the showdown everyone looks for the winner, and not for what might have been.
  const shown = useLater(now, hand.result ? 0 : boardSeen(hand)).split(',').map((odds) => (odds === '' ? null : Number(odds)));
  const most = Math.max(...shown.map((odds) => odds ?? 0));
  return (
    <AnimatePresence>
      {shown.map((odds, at) => {
        const seat = view.seats[at];
        const place = layout.places[relativeSeat(at, view.you.seat)];
        if (odds === null || !seat || !place) return null;
        const mine = at === view.you.seat;
        const { x, y, width } = place.shown;
        // Yours are at the top of your cards, because your name covers the other end.
        const edge = (width * CARD_RATIO) / 2;
        return (
          <motion.span
            key={at} className="odds" role="img" data-most={odds === most || undefined} data-gone={odds === 0 || undefined} aria-label={t.odds(mine ? t.you : seat.name, mine, odds)}
            style={{ left: x, top: mine ? y - edge : y + edge }}
            initial={{ opacity: 0, scale: 0.6, x: '-50%', y: '-50%' }}
            animate={{ opacity: 1, scale: 1, x: '-50%', y: '-50%', transition: { delay: 1.1, duration: 0.45 } }}
            exit={{ opacity: 0, x: '-50%', y: '-50%', transition: { duration: 0.25 } }}
          >
            <Count value={odds} />%
          </motion.span>
        );
      })}
    </AnimatePresence>
  );
}

interface TagProps {
  view: TableView;
  seat: SeatView;
  hand: HandView | null;
  mine: boolean;
  /** No hand is going on, so your own tag looks like everyone else's. */
  apart: boolean;
  /** Adds what a move cost. Without it, the number is written next to the chips on the table. */
  amounts: boolean;
}

function Tag({ view, seat, hand, mine, apart, amounts }: TagProps) {
  const t = useText();
  const result = hand?.result;
  const shown = result?.shown.find((s) => s.seat === seat.seat);
  const shownHand = useLater(shown && (amounts ? shortText : shownText)(shown, t.lang), shown ? PACE.callWinner - 0.3 : 0);
  // First everyone sees who won, then the chips come over.
  const payout = result?.payouts.find((p) => p.seat === seat.seat)?.amount;
  const arrives = (result?.shown.length ? PACE.payWinner : 0.6) + PACE.chips * 0.7;
  const won = useLater(payout, payout === undefined ? 0 : result?.shown.length ? PACE.callWinner : 0.4);
  const paid = useLater(payout, payout === undefined ? 0 : arrives);

  const acting = hand?.toAct === seat.seat && hand.turn;
  // The host can pause a turn or give it more time. All clocks then start over from what is left.
  const still = view.paused;
  const clock = acting ? `${acting.id}-${acting.totalMs}-${still}` : null;
  const last = seat.hand?.lastAction;
  // Whoever loses everything is out for good, but only once the winner has the chips.
  const lost = seat.stack === 0 && (!seat.hand || Boolean(result));
  const out = useLater(lost, lost && seat.hand ? arrives + 0.8 : 0);
  const status = out ? t.empty : !seat.connected ? t.disconnected : seat.away ? t.away : null;
  const note = mine && !apart ? null : (status ?? (amounts ? shownHand : null));

  let move: { key: string; tone: string; text: string } | null = null;
  if (paid !== undefined) move = { key: 'won', tone: 'won', text: `+${t.chips(paid)}` };
  else if (shownHand && !mine && !amounts) move = { key: 'shown', tone: 'shown', text: shownHand };
  else if (last && !result && !(acting && !last.label.endsWith('blind'))) {
    const words = last.label === 'raise' && !amounts ? t.raised : t.moves[last.label];
    const cost = amounts && last.amount > 0 && last.label !== 'all in' ? ` ${t.chips(last.amount)}` : '';
    move = { key: `${hand?.street}-${last.label}-${last.amount}`, tone: last.label, text: words + cost };
  }

  return (
    <div
      className="tag"
      data-mine={mine || undefined}
      data-acting={acting ? true : undefined}
      data-out={seat.hand?.folded || status ? true : undefined}
      data-won={won !== undefined || championOf(view)?.seat === seat.seat || undefined}
    >
      {(!mine || apart) && <Portrait mask={seat.mask} />}
      {acting && !mine && <Ring key={`ring-${clock}`} still={still} remaining={acting.remainingMs} total={acting.totalMs} />}
      {acting && mine ? (
        <span className="move" data-tone="turn">{t.turn} <Seconds key={clock} still={still} remaining={acting.remainingMs} /></span>
      ) : (
        <AnimatePresence initial={false}>
          {move && (
            <motion.span key={move.key} className="move" data-tone={move.tone} exit={{ opacity: 0, transition: { duration: 0.25 } }}>{move.text}</motion.span>
          )}
        </AnimatePresence>
      )}
      <span className="tag-name" title={seat.name}>{mine ? t.you : seat.name}</span>
      <strong className="tag-stack"><Count value={seat.stack} delay={payout === undefined ? 0 : arrives} /></strong>
      {note && <span key={note} className="tag-note">{note}</span>}
      {mine && hand && <Holding key={`hand-${hand.number}`} view={view} hand={hand} />}
      {acting && <Clock key={`clock-${clock}`} still={still} remaining={acting.remainingMs} total={acting.totalMs} />}
    </div>
  );
}

/** What you hold is only named once you have seen the cards, or it would give them away. */
function Holding({ view, hand }: { view: TableView; hand: HandView }) {
  const text = holdingText(view, useText().lang);
  const [covered, setCovered] = useState(() => isBeingDealt(hand, view.seats));
  const opens = ownCardsSeen(hand, view.seats.filter((seat) => seat?.hand).length);
  useEffect(() => {
    if (!covered) return;
    const timer = setTimeout(() => setCovered(false), opens * 1000);
    return () => clearTimeout(timer);
  }, [covered, opens]);
  const shown = useLater(covered ? null : text, covered || !text || hand.result ? 0 : boardSeen(hand));
  return shown && <span key={shown} className="tag-note">{shown}</span>;
}

/** Recompute from a deadline, including after a background tab stops receiving timers. */
function Seconds({ remaining, still }: { remaining: number; still: boolean }) {
  const [seconds, setSeconds] = useState(() => Math.ceil(remaining / 1000));
  useEffect(() => {
    if (still) return;
    const end = performance.now() + remaining;
    const tick = setInterval(() => {
      const left = Math.max(0, Math.ceil((end - performance.now()) / 1000));
      setSeconds(left);
      if (left === 0) clearInterval(tick);
    }, 250);
    return () => clearInterval(tick);
  }, [remaining, still]);
  return <b data-low={seconds <= 5 || undefined}>{seconds}s</b>;
}

interface ClockProps {
  remaining: number;
  total: number;
  /** The game is paused, so the clock shows what is left without running. */
  still: boolean;
}

/** A bar that runs out. It starts where the server's clock was when this turn first showed up. */
export function Clock({ remaining, total, still }: ClockProps) {
  const [start] = useState({ remaining, total });
  return (
    <span
      className="clock" data-still={still || undefined}
      style={{ animationDuration: `${start.total}ms`, animationDelay: `${start.remaining - start.total}ms` }}
      aria-hidden
    />
  );
}

/** The same clock as a ring around the portrait. Two halves turn out of sight, one after the other. */
function Ring({ remaining, total, still }: ClockProps) {
  const [start] = useState({ remaining, total });
  return (
    <span className="ring" data-still={still || undefined} style={{ '--total': `${start.total}ms`, '--since': `${start.remaining - start.total}ms` } as CSSProperties} aria-hidden>
      <i /><i />
    </span>
  );
}
