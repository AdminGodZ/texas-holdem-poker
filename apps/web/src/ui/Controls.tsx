import type { Action } from '@poker/engine';
import type { TableView } from '@poker/protocol';
import { type CSSProperties, type KeyboardEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { audio } from '../lib/audio.ts';
import { chips } from '../lib/story.ts';
import { Button } from './bits.tsx';
import { Clock } from './Tags.tsx';

type Legal = NonNullable<TableView['you']['legal']>;
type Plan = { kind: 'check or fold' } | { kind: 'check' } | { kind: 'call'; amount: number };

interface Props {
  view: TableView;
  onAct: (turnId: number, action: Action) => Promise<void>;
  onRebuy: () => void;
  onBack: () => void;
}

/** The highest bet anyone has in front of them right now. */
const highestBet = (view: TableView): number => Math.max(0, ...view.seats.map((seat) => seat?.hand?.bet ?? 0));

/** Everything you can do at this moment, always in the same corner. */
export function Controls({ view, onAct, onRebuy, onBack }: Props) {
  const { hand, you } = view;
  const me = you.seat === null ? null : view.seats[you.seat];
  const [plan, setPlan] = useState<{ street: string; plan: Plan } | null>(null);
  const street = `${hand?.number}-${hand?.street}`;
  const current = plan?.street === street ? plan.plan : null;

  if (you.seat === null) {
    return <Note title="You are watching">{you.queue ? `This table is full. You are number ${you.queue} in line for the next free seat.` : 'This table is full.'}</Note>;
  }
  if (you.outOfChips) {
    return (
      // Comes in late, so it does not cover the hand that just cost you everything.
      <Note late title="You are out of chips" action={<Button look="ember" onClick={onRebuy}>Get {chips(view.settings.startingChips)} new chips</Button>} />
    );
  }
  if (you.away) {
    return <Note title="You are taking a break" action={<Button look="ember" onClick={onBack}>I am back</Button>}>You keep your seat, and hands go on without you.</Note>;
  }
  if (view.phase === 'paused') return <Note title="Waiting for another player">The next hand starts as soon as someone sits down.</Note>;
  if (!hand || !me?.hand) return hand ? <Note title="You are in with the next hand">This one started without you.</Note> : null;
  if (hand.result || hand.runout || me.hand.folded || me.hand.allIn) return null;
  if (you.legal && hand.turn) {
    return <Turn key={hand.turn.id} view={view} legal={you.legal} turn={hand.turn} plan={current} onAct={onAct} />;
  }

  const toCall = Math.min(highestBet(view) - me.hand.bet, me.stack);
  // A blind has not acted yet, so it still gets a turn even with nothing to call.
  const choose = (next: Plan, on: boolean) => {
    audio.play('ui-tap');
    setPlan(on ? { street, plan: next } : null);
  };
  const second: Plan = toCall > 0 ? { kind: 'call', amount: toCall } : { kind: 'check' };
  const secondOn = current?.kind === second.kind && (current.kind !== 'call' || (second.kind === 'call' && current.amount === second.amount));
  const settled = me.hand.lastAction && !me.hand.lastAction.label.endsWith('blind') && toCall === 0;
  if (settled || !hand.turn) return null;
  return (
    <div className="controls plans" role="group" aria-label="Decide before your turn">
      <PlanBox label="Check or fold" checked={current?.kind === 'check or fold'} onChange={(on) => choose({ kind: 'check or fold' }, on)} />
      <PlanBox label={toCall > 0 ? `Call ${chips(toCall)}` : 'Check'} checked={secondOn} onChange={(on) => choose(second, on)} />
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

function Note({ title, children, action, late = false }: { title: string; children?: ReactNode; action?: ReactNode; late?: boolean }) {
  return (
    <div className="controls note" role="status" data-late={late || undefined}>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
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
  const { raise } = legal;
  const [to, setTo] = useState(raise?.min ?? 0);
  const [sent, setSent] = useState(false);
  const [planned] = useState(() => resolve(plan, legal));
  const step = view.settings.smallBlind;
  const bet = highestBet(view);
  const pot = view.hand?.pot ?? 0;
  const allIn = to === raise?.max;

  const act = useCallback(
    (action: Action) => {
      setSent(true);
      // If it did not get through, the buttons come back.
      onAct(turn.id, action).catch(() => setSent(false));
    },
    [onAct, turn.id],
  );
  const pick = useCallback(
    (amount: number) => {
      if (!raise) return;
      const rounded = amount >= raise.max ? raise.max : Math.round(amount / step) * step;
      setTo(Math.min(raise.max, Math.max(raise.min, rounded)));
    },
    [raise, step],
  );

  useEffect(() => {
    if (!planned) return;
    const timer = setTimeout(() => act(planned), 380);
    return () => clearTimeout(timer);
  }, [planned, act]);

  // A quiet tick when time is nearly up.
  const [deadline] = useState(turn.remainingMs);
  useEffect(() => {
    if (sent) return;
    const timers = [5000, 3500, 2000].filter((left) => left < deadline).map((left) => setTimeout(() => audio.play('time-low'), deadline - left));
    return () => timers.forEach(clearTimeout);
  }, [deadline, sent]);

  const latest = useRef<(key: string) => boolean>(() => false);
  useEffect(() => {
    latest.current = (key) => {
      if (sent) return false;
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
      if (event.ctrlKey || event.metaKey || event.altKey || target.closest('input, textarea, dialog')) return;
      if (latest.current(event.key.toLowerCase())) event.preventDefault();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  // Small bets get most of the slider, because that is where precision matters.
  const span = raise ? raise.max - raise.min : 0;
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
        { label: 'Min', amount: raise.min },
        { label: 'Half pot', amount: portion(0.5) },
        { label: 'Pot', amount: portion(1) },
        { label: 'All in', amount: raise.max },
      ]
    : [];

  return (
    <div className="controls turn" role="group" aria-label="Your turn" data-sent={sent || planned ? true : undefined}>
      <Clock remaining={turn.remainingMs} total={turn.totalMs} />
      {raise && span > 0 && (
        <div className="sizing">
          <div className="presets">
            {presets.map(({ label, amount }) => (
              <button key={label} type="button" disabled={amount < raise.min} onClick={() => { audio.play('ui-tap'); pick(amount); }}>{label}</button>
            ))}
          </div>
          <input
            type="range" min={0} max={STEPS} value={position} aria-label="Amount to bet" aria-valuetext={chips(to)}
            style={{ '--filled': `${(position / STEPS) * 100}%` } as CSSProperties}
            onKeyDown={slideByKey}
            onChange={(event) => pick(raise.min + span * (Number(event.target.value) / STEPS) ** 2)}
          />
        </div>
      )}
      <div className="moves">
        <Button look="plum" disabled={sent || legal.canCheck} onClick={() => act({ type: 'fold' })}>
          <span>Fold</span><kbd>F</kbd>
        </Button>
        <Button look="cream" disabled={sent} onClick={() => act({ type: legal.canCheck ? 'check' : 'call' })}>
          <span>{legal.canCheck ? 'Check' : 'Call'}</span>
          {!legal.canCheck && <b>{chips(legal.callAmount)}</b>}
          <kbd>C</kbd>
        </Button>
        <Button look="ember" disabled={sent || !raise} onClick={() => act({ type: 'raise', to })}>
          <span>{!raise ? 'Raise' : allIn ? 'All in' : bet > 0 ? 'Raise to' : 'Bet'}</span>
          {raise && <b>{chips(to)}</b>}
          <kbd>R</kbd>
        </Button>
      </div>
    </div>
  );
}
