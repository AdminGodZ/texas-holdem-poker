import type { Action, Card } from '@poker/engine';
import type { TableView } from '@poker/protocol';
import { AnimatePresence, motion } from 'motion/react';
import { type CSSProperties, type KeyboardEvent, type ReactNode, useCallback, useEffect, useRef, useState, type WheelEvent } from 'react';
import { cardText } from '../i18n/cards.ts';
import { type Text, useText } from '../i18n/index.ts';
import { audio } from '../lib/audio.ts';
import { isBeingDealt, isDecided } from '../lib/story.ts';
import { MiniCard } from '../scene/Card.tsx';
import { Button, Icon } from './bits.tsx';
import { Clock } from './Tags.tsx';

type Legal = NonNullable<TableView['you']['legal']>;
type Plan = { kind: 'check or fold' } | { kind: 'check' } | { kind: 'call'; amount: number };

interface Props {
  view: TableView;
  onAct: (turnId: number, action: Action) => Promise<void>;
  onBack: () => void;
  onShow: (cards: (0 | 1)[]) => void;
}

/** The highest bet anyone has in front of them right now. */
const highestBet = (view: TableView): number => Math.max(0, ...view.seats.map((seat) => seat?.hand?.bet ?? 0));

/** One quiet line about what everyone is waiting for. */
function waitingFor(view: TableView, t: Text): string {
  const { hand, seats } = view;
  if (!hand) return '';
  if (hand.result) return isDecided(view) ? t.decided : t.nextSoon;
  const acting = hand.toAct === null ? null : seats[hand.toAct];
  if (acting) return t.thinking(acting.name);
  if (hand.runout) return t.allInNow;
  if (isBeingDealt(hand, seats)) return t.dealing;
  // Every new card clears the moves of the last betting round.
  const over = seats.some((seat) => seat?.hand?.lastAction);
  return over ? t.coming[hand.street] : t.street[hand.street];
}

/** Everything you can do at this moment, always in the same row right below your cards. */
export function Controls({ view, onAct, onBack, onShow }: Props) {
  const t = useText();
  const { hand, you } = view;
  const me = you.seat === null ? null : view.seats[you.seat];
  const [plan, setPlan] = useState<{ street: string; plan: Plan } | null>(null);
  const street = `${hand?.number}-${hand?.street}`;
  const current = plan?.street === street ? plan.plan : null;

  if (you.seat === null) {
    return <Note title={t.watch}>{you.queue ? t.queue(you.queue) : t.full}</Note>;
  }
  // Comes in late, so it does not cover the hand that just cost you everything.
  if (you.out) return <Note late title={t.out}>{t.outHint}</Note>;
  if (you.away) {
    return <Note title={t.onBreak} action={<Button look="ember" onClick={onBack}>{t.return}</Button>}>{t.onBreakHint}</Note>;
  }
  if (view.phase === 'waiting') return <Note title={t.waiting}>{t.waitingHint}</Note>;
  if (!hand || !me?.hand) return hand ? <Note title={t.next}>{t.nextHint}</Note> : null;
  if (you.show) return <Show view={view} clock={you.show} mine={me.hand.cards} bared={hand.bared} onShow={onShow} />;
  if (hand.result || hand.runout || me.hand.folded || me.hand.allIn) return <Quiet text={waitingFor(view, t)} />;
  if (you.legal && hand.turn) {
    return <Turn key={hand.turn.id} view={view} legal={you.legal} turn={hand.turn} plan={current} onAct={onAct} />;
  }

  const toCall = Math.min(highestBet(view) - me.hand.bet, me.stack);
  const choose = (next: Plan, on: boolean) => {
    audio.play('ui-tap');
    setPlan(on ? { street, plan: next } : null);
  };
  const second: Plan = toCall > 0 ? { kind: 'call', amount: toCall } : { kind: 'check' };
  const secondOn = current?.kind === second.kind && (current.kind !== 'call' || (second.kind === 'call' && current.amount === second.amount));
  // A blind has not acted yet, so it still gets a turn even with nothing to call.
  const settled = me.hand.lastAction && !me.hand.lastAction.label.endsWith('blind') && toCall === 0;
  if (settled || !hand.turn) return <Quiet text={waitingFor(view, t)} />;
  return (
    <div className="controls plans" role="group" aria-label={t.decide}>
      <p>{waitingFor(view, t)}</p>
      <PlanBox label={t.checkFold} checked={current?.kind === 'check or fold'} onChange={(on) => choose({ kind: 'check or fold' }, on)} />
      <PlanBox label={toCall > 0 ? `${t.call} ${t.chips(toCall)}` : t.check} checked={secondOn} onChange={(on) => choose(second, on)} />
    </div>
  );
}

/** Everyone folded and the pot is yours. What you had stays your secret unless you turn it over. */
function Show({ view, clock, mine, bared, onShow }: { view: TableView; clock: { remainingMs: number; totalMs: number }; mine: (Card | null)[]; bared: number[]; onShow: Props['onShow'] }) {
  const t = useText();
  const hidden = ([0, 1] as const).filter((i) => !bared.includes(i));
  return (
    <div className="controls show" role="group" aria-label={t.showTitle}>
      <Clock key={`${bared.length}-${view.paused}`} still={view.paused} remaining={clock.remainingMs} total={clock.totalMs} />
      <div>
        <strong>{t.showTitle}</strong>
        <p>{hidden.length === 2 ? t.showHint : t.showMore}</p>
      </div>
      {hidden.map((i) => mine[i] != null && (
        <button key={i} type="button" className="show-card" aria-label={t.showCard(cardText(mine[i], t.lang).name)} onClick={() => onShow([i])}>
          <MiniCard card={mine[i]} />
        </button>
      ))}
      {hidden.length === 2 && <Button look="line" onClick={() => onShow([...hidden])}>{t.showBoth}</Button>}
    </div>
  );
}

/**
 * Takes the place of the controls for everyone while the game is paused. Those are only hidden, so a move or an
 * amount picked before is still there afterwards.
 */
export function Paused({ view, onResume }: { view: TableView; onResume: () => void }) {
  const t = useText();
  const { isHost, mayResume } = view.you;
  const hint = isHost ? t.pausedHint : mayResume ? t.hostGone : t.waitingForHost(view.seats.find((seat) => seat?.isHost)?.name);
  return <Note pause title={t.paused} action={mayResume && <Button look="ember" onClick={onResume}>{t.goOn}</Button>}>{hint}</Note>;
}

function Quiet({ text }: { text: string }) {
  return (
    <div className="controls quiet">
      <AnimatePresence mode="wait" initial={false}>
        <motion.p key={text} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>{text}</motion.p>
      </AnimatePresence>
    </div>
  );
}

function PlanBox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="plan">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function Note({ title, children, action, late = false, pause = false }: { title: string; children?: ReactNode; action?: ReactNode; late?: boolean; pause?: boolean }) {
  return (
    <div className="controls note" role="status" data-late={late || undefined} data-pause={pause || undefined}>
      <div>
        <strong>{title}</strong>
        {children && <p>{children}</p>}
      </div>
      {action}
    </div>
  );
}

/** What a plan made earlier means now, or null if things changed too much. */
function resolve(plan: Plan | null, legal: Legal): Action | null {
  if (plan?.kind === 'check or fold') return { type: legal.canCheck ? 'check' : 'fold' };
  if (plan?.kind === 'check') return legal.canCheck ? { type: 'check' } : null;
  if (plan?.kind === 'call') return !legal.canCheck && legal.callAmount === plan.amount ? { type: 'call' } : null;
  return null;
}

const STEPS = 1000;

function Turn({ view, legal, turn, plan, onAct }: { view: TableView; legal: Legal; turn: { id: number; remainingMs: number; totalMs: number }; plan: Plan | null; onAct: Props['onAct'] }) {
  const t = useText();
  const { raise } = legal;
  const [to, setTo] = useState(raise?.min ?? 0);
  const [sent, setSent] = useState(false);
  /** A move picked in advance. It is dropped as soon as anything is sent, so it can never be sent on top. */
  const [planned, setPlanned] = useState(() => resolve(plan, legal));
  const step = view.blinds.small;
  const bet = highestBet(view);
  const pot = view.hand?.pot ?? 0;
  const allIn = to === raise?.max;
  const still = view.paused;

  const act = useCallback(
    (action: Action) => {
      setSent(true);
      setPlanned(null);
      // If it did not get through, the buttons come back.
      onAct(turn.id, action).catch(() => setSent(false));
    },
    [onAct, turn.id],
  );
  /** The closest amount that may be bet. */
  const near = (amount: number): number => {
    if (!raise) return 0;
    const rounded = amount >= raise.max ? raise.max : Math.round(amount / step) * step;
    return Math.min(raise.max, Math.max(raise.min, rounded));
  };
  const pick = (amount: number) => setTo(near(amount));

  useEffect(() => {
    if (!planned || still) return;
    const timer = setTimeout(() => act(planned), 380);
    return () => clearTimeout(timer);
  }, [planned, act, still]);

  // A quiet tick when time is nearly up. It moves back if the host gives more time or pauses the game.
  const [clock, setClock] = useState({ ...turn, still });
  if (clock.totalMs !== turn.totalMs || clock.still !== still) setClock({ ...turn, still });
  useEffect(() => {
    if (sent || clock.still) return;
    const timers = [5000, 3500, 2000].filter((left) => left < clock.remainingMs).map((left) => setTimeout(() => audio.play('time-low'), clock.remainingMs - left));
    return () => timers.forEach(clearTimeout);
  }, [clock, sent]);

  const latest = useRef<(key: string) => boolean>(() => false);
  useEffect(() => {
    latest.current = (key) => {
      if (sent || still) return false;
      if (key === 'f' && !legal.canCheck) act({ type: 'fold' });
      else if (key === 'c') act({ type: legal.canCheck ? 'check' : 'call' });
      else if (key === 'r' && raise) act({ type: 'raise', to });
      else if (key === 'arrowup') pick(to + step * 2);
      else if (key === 'arrowdown') pick(to - step * 2);
      else return false;
      return true;
    };
  });
  useEffect(() => {
    const press = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.repeat && !event.key.startsWith('Arrow')) return;
      if (event.ctrlKey || event.metaKey || event.altKey || target.closest('input, textarea') || document.querySelector('dialog[open]')) return;
      if (latest.current(event.key.toLowerCase())) event.preventDefault();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  // Small bets get most of the slider, because that is where precision matters.
  const span = raise ? raise.max - raise.min : 0;
  const sizes = raise !== null && span > 0;
  const scrolled = useRef(0);
  const scroll = (event: WheelEvent) => {
    scrolled.current += event.deltaY;
    // Mice send few big steps and trackpads many small ones. Both move by about the same.
    const steps = Math.trunc(scrolled.current / 40);
    scrolled.current -= steps * 40;
    if (steps) pick(to - Math.sign(steps) * Math.min(3, Math.abs(steps)) * step * 2);
  };
  const position = span ? Math.round(Math.sqrt((to - (raise?.min ?? 0)) / span) * STEPS) : STEPS;
  const slideByKey = (event: KeyboardEvent) => {
    const direction = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    pick(to + direction * step * 2);
  };
  // A pot-sized raise first calls, then adds as much as is in the middle after that.
  const portion = (share: number) => bet + (pot + legal.callAmount) * share;
  const presets = raise
    ? [
        { label: t.min, amount: raise.min },
        { label: t.half, amount: portion(0.5) },
        { label: t.pot, amount: portion(1) },
        { label: t.allIn, amount: raise.max },
      ]
    : [];

  return (
    <div className="controls turn" role="group" aria-label={t.turn} data-sent={sent || planned ? true : undefined}>
      <Clock key={`${turn.totalMs}-${still}`} still={still} remaining={turn.remainingMs} total={turn.totalMs} />
      <div className="moves" data-sizing={sizes || undefined}>
        <Button look="line" className="fold" disabled={sent || legal.canCheck} onClick={() => act({ type: 'fold' })}>
          <span>{t.fold}</span><kbd>F</kbd>
        </Button>
        <Button look="stay" disabled={sent} onClick={() => act({ type: legal.canCheck ? 'check' : 'call' })}>
          <span>{legal.canCheck ? t.check : t.call}</span>
          {!legal.canCheck && <b>{t.chips(legal.callAmount)}</b>}
          <kbd>C</kbd>
        </Button>
        {sizes && (
          <div className="sizing" onWheel={scroll}>
            <div className="presets">
              {presets.map(({ label, amount }) => (
                <button key={label} type="button" disabled={amount < raise.min} aria-pressed={to === near(amount)} onClick={() => { audio.play('ui-tap'); pick(amount); }}>{label}</button>
              ))}
            </div>
            <div className="amount">
              <button type="button" aria-label={t.less} disabled={to <= raise.min} onClick={() => pick(to - step * 2)}><Icon name="less" /></button>
              <input
                type="range" min={0} max={STEPS} value={position} aria-label={t.amount} aria-valuetext={t.chips(to)}
                style={{ '--filled': `${(position / STEPS) * 100}%` } as CSSProperties}
                onKeyDown={slideByKey}
                onChange={(event) => pick(raise.min + span * (Number(event.target.value) / STEPS) ** 2)}
              />
              <button type="button" aria-label={t.more} disabled={to >= raise.max} onClick={() => pick(to + step * 2)}><Icon name="more" /></button>
            </div>
          </div>
        )}
        {raise && (
          <Button look="ember" className="raise" data-all-in={allIn || undefined} disabled={sent} onClick={() => act({ type: 'raise', to })}>
            <span>{allIn ? t.allIn : bet > 0 ? t.raiseTo : t.bet}</span>
            <b>{t.chips(to)}</b>
            <kbd>R</kbd>
          </Button>
        )}
      </div>
    </div>
  );
}
