import { parseCards } from '@poker/engine';
import { useText } from '../i18n/index.ts';
import { updateSettings, useSettings } from '../lib/settings.ts';
import { MiniCard } from '../scene/Card.tsx';
import { Dialog, Slider, Toggle } from './bits.tsx';

const SAMPLE = parseCards('As Kh Qc Jd');

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const t = useText();
  const settings = useSettings();
  return (
    <Dialog title={t.settings} onClose={onClose}>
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
