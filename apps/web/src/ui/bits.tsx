import type { TableSettings } from '@poker/protocol';
import { problems } from '@poker/protocol/messages';
import { HANDS_PER_BLIND, TURN_SECONDS } from '@poker/protocol/options';
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useId, useRef } from 'react';
import { useText } from '../i18n/index.ts';
import { audio } from '../lib/audio.ts';
import { Count } from './Count.tsx';

const ICONS = {
  addUser: 'M14 8a4 4 0 11-8 0 4 4 0 018 0M3 20v-1c0-3.5 3-5 7-5 2 0 3.4.4 4.5 1M19 12v7M15.5 15.5h7',
  login: 'M14 4h5a1 1 0 011 1v14a1 1 0 01-1 1h-5M3 12h12M10 7l5 5-5 5',
  bot: 'M5 8h14a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2v-8a2 2 0 012-2zM12 8V4M11 3h2M8 13v2M16 13v2M1 12v4M23 12v4',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6L6 18',
  link: 'M9.5 14.5l5-5M8 11l-2.2 2.2a3.5 3.5 0 005 5L13 16M16 13l2.2-2.2a3.5 3.5 0 00-5-5L11 8',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  cards: 'M4.5 8.2l8-2.4a1 1 0 011.2.7l2.9 9.6a1 1 0 01-.7 1.2l-8 2.4a1 1 0 01-1.2-.7L3.8 9.4a1 1 0 01.7-1.2zM16 5.5l3.3.8a1 1 0 01.7 1.2L18 15.5',
  people: 'M9 11.5a3.2 3.2 0 100-6.4 3.2 3.2 0 000 6.4zM3 19c.4-3.3 2.8-5 6-5s5.6 1.7 6 5M16 5.5a3 3 0 010 5.7M17.5 14.3c2 .6 3.2 2.2 3.5 4.7',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 010 6M18 6.5a7.8 7.8 0 010 11',
  muted: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  scene: 'M5 5h14a1.5 1.5 0 011.5 1.5v11A1.5 1.5 0 0119 19H5a1.5 1.5 0 01-1.5-1.5v-11A1.5 1.5 0 015 5zM4 16.5l4.6-4.8 3.6 3.6 2.6-2.4 5 4.4M15.6 9.6a1.3 1.3 0 100-2.6 1.3 1.3 0 000 2.6z',
  settings: 'M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9M15.2 9.7a2.2 2.2 0 100-4.4 2.2 2.2 0 000 4.4zM8.7 18.7a2.2 2.2 0 100-4.4 2.2 2.2 0 000 4.4z',
  smile: 'M12 20.5a8.5 8.5 0 100-17 8.5 8.5 0 000 17zM8.5 14c.8 1.3 2 2 3.5 2s2.7-.7 3.5-2M9 9.5v.6M15 9.5v.6',
  pause: 'M8.5 5.5v13M15.5 5.5v13',
  away: 'M5 9.5h11v4.7a4.6 4.6 0 01-4.6 4.6H9.6A4.6 4.6 0 015 14.2zM16 11h1.4a2.4 2.4 0 010 4.8h-1.7M8.5 3.8v2.4M12.5 3.8v2.4',
  lock: 'M7 11h10a1.5 1.5 0 011.5 1.5v6A1.5 1.5 0 0117 20H7a1.5 1.5 0 01-1.5-1.5v-6A1.5 1.5 0 017 11zM8.5 11V8a3.5 3.5 0 017 0v3',
  less: 'M6 12h12',
  more: 'M6 12h12M12 6v12',
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={ICONS[name]} />
    </svg>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: 'ember' | 'stay' | 'cream' | 'plum' | 'line' | 'quiet';
}

export function Button({ look = 'plum', className = '', onClick, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      className={`button button-${look} ${className}`}
      onClick={(event) => {
        audio.play('ui-tap');
        onClick?.(event);
      }}
    />
  );
}

export function IconButton({ icon, label, ...rest }: { icon: IconName; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="icon-button" aria-label={label} title={label} {...rest}>
      <Icon name={icon} />
    </button>
  );
}

/** A window over the picture. Escape, the close button and a click outside all close it. */
export function Dialog({ title, aside, onClose, children, wide = false }: {
  title: string;
  /** Stands next to the title. */
  aside?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean | 'gallery';
}) {
  const t = useText();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    dialog.current?.showModal();
    audio.play('ui-open');
  }, []);
  return (
    <dialog
      ref={dialog}
      className="dialog"
      data-wide={wide || undefined}
      aria-labelledby={heading}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) dialog.current.close();
      }}
    >
      <div className="dialog-body">
        <header>
          <h2 id={heading}>{title}</h2>
          {aside}
          <IconButton icon="close" label={t.close} onClick={() => dialog.current?.close()} />
        </header>
        {children}
      </div>
    </dialog>
  );
}

interface ChoiceProps<T extends string | number> {
  label: string;
  hint?: string | undefined;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** One pick out of a few, all visible at once. */
export function Choice<T extends string | number>({ label, hint, options, value, onChange }: ChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset className="choice" aria-describedby={hint ? `${name}-hint` : undefined}>
      <legend>{label}</legend>
      <div>
        {options.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name={name}
              checked={option.value === value}
              onChange={() => {
                audio.play('ui-tap');
                onChange(option.value);
              }}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {hint && <small id={`${name}-hint`}>{hint}</small>}
    </fieldset>
  );
}

type TurnSeconds = TableSettings['turnSeconds'];

export function TurnTimer({ hint, value, onChange }: { hint?: string; value: TurnSeconds; onChange: (value: TurnSeconds) => void }) {
  const t = useText();
  return <Choice label={t.timer} hint={hint} options={TURN_SECONDS.map((seconds) => ({ value: seconds, label: `${seconds} s` }))} value={value} onChange={onChange} />;
}

export function RisingBlinds({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const t = useText();
  return <Toggle label={t.rising} hint={t.risingHint(HANDS_PER_BLIND)} checked={checked} onChange={onChange} />;
}

export function Slider({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="slider">
      <span>{label}</span>
      <input
        type="range" aria-label={label} min={0} max={100} step={5} value={Math.round(value * 100)}
        style={{ '--filled': `${value * 100}%` } as React.CSSProperties}
        onChange={(event) => onChange(Number(event.target.value) / 100)}
      />
      <output>{Math.round(value * 100)}</output>
    </label>
  );
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="toggle">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input
        type="checkbox" role="switch" checked={checked}
        onChange={(event) => {
          audio.play('ui-tap');
          onChange(event.target.checked);
        }}
      />
    </label>
  );
}

interface FieldProps {
  label: string;
  hint?: string;
  name: string;
  type?: 'text' | 'password';
  autoComplete: string;
  autoFocus?: boolean;
  maxLength?: number;
}

export function Field({ label, hint, type = 'text', ...input }: FieldProps) {
  const id = useId();
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type={type} required spellCheck={false} autoCapitalize="none" autoCorrect="off" aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}

export function Problem({ children }: { children: string | null }) {
  const t = useText();
  return children ? <p className="problem" role="alert">{t.error(children)}</p> : null;
}

/** An amount of gold, with a coin in front of it. */
export function Gold({ amount, plus = false }: { amount: number; plus?: boolean }) {
  const t = useText();
  return <span className="gold" role="img" aria-label={t.goldAmount(amount)}><i className="coin" />{plus && '+'}<Count value={amount} /></span>;
}

/** A plain message from anything that was thrown. */
export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : problems.unknown);
