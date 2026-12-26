import { parseCards } from '@poker/engine';
import type { TableSettings } from '@poker/protocol';
import { type ReactNode, startTransition, useOptimistic, useState } from 'react';
import { useText } from '../i18n/index.ts';
import { ask } from '../lib/connection.ts';
import { updateSettings, useSettings } from '../lib/settings.ts';
import { MiniCard } from '../scene/Card.tsx';
import { Dialog, messageOf, Problem, RisingBlinds, Slider, Toggle, TurnTimer } from './bits.tsx';

const SAMPLE = parseCards('As Kh Qc Jd');

/** Your own preferences. A table can add what the host decides for everyone. */
export function SettingsDialog({ onClose, children }: { onClose: () => void; children?: ReactNode }) {
  const t = useText();
  const settings = useSettings();
  return (
    <Dialog title={t.settings} onClose={onClose}>
      {children}
      <LanguageSwitch />
      <Toggle label={t.sound} checked={!settings.muted} onChange={(on) => updateSettings({ muted: !on })} />
      <Slider label={t.effects} value={settings.effects} onChange={(effects) => updateSettings({ effects })} />
      <Slider label={t.music} value={settings.music} onChange={(music) => updateSettings({ music })} />
      <Toggle
        label={t.fourColors}
        hint={t.fourHint}
        checked={settings.deck === 'four'}
        onChange={(on) => updateSettings({ deck: on ? 'four' : 'two' })}
      />
      <div className="sample-cards">{SAMPLE.map((card) => <MiniCard key={card} card={card} />)}</div>
      <Toggle
        label={t.calm}
        hint={t.calmHint}
        checked={settings.motion === 'calm'}
        onChange={(on) => updateSettings({ motion: on ? 'calm' : 'full' })}
      />
    </Dialog>
  );
}

type HostRule = Pick<TableSettings, 'turnSeconds' | 'rising'>;

/** What the host can change for everyone without interrupting the game. */
export function HostRules({ turnSeconds, rising }: HostRule) {
  const t = useText();
  // The pick shows at once. If the server does not accept it, it jumps back by itself.
  const [shown, show] = useOptimistic({ turnSeconds, rising }, (now, next: Partial<HostRule>) => ({ ...now, ...next }));
  const [problem, setProblem] = useState<string | null>(null);
  const change = (next: Partial<HostRule>, send: Parameters<typeof ask>[0]) => startTransition(async () => {
    show(next);
    setProblem(null);
    try {
      await ask(send);
    } catch (error) {
      setProblem(messageOf(error));
    }
  });
  return (
    <div className="host-rules">
      <TurnTimer hint={t.timerHint} value={shown.turnSeconds} onChange={(next) => change({ turnSeconds: next }, (socket, ack) => socket.emit('table:turn-seconds', { turnSeconds: next }, ack))} />
      <RisingBlinds checked={shown.rising} onChange={(next) => change({ rising: next }, (socket, ack) => socket.emit('table:rising', { rising: next }, ack))} />
      <Problem>{problem}</Problem>
    </div>
  );
}

export function LanguageSwitch({ compact = false }: { compact?: boolean }) {
  const t = useText();
  return (
    <div className={compact ? 'language compact' : 'language'}>
      {!compact && <span>{t.language}</span>}
      <div className="languages" role="group" aria-label={t.language}>
        {(['en', 'de'] as const).map((lang) => {
          const label = lang === 'de' ? 'Deutsch' : 'English';
          return (
            <button key={lang} type="button" lang={lang} aria-label={label} title={label} aria-pressed={lang === t.lang}
              onClick={() => updateSettings({ language: lang })}>
              {compact ? lang.toUpperCase() : label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
