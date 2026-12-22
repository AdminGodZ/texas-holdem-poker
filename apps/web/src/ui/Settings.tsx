import { parseCards } from '@poker/engine';
import { updateSettings, useSettings } from '../lib/settings.ts';
import { MiniCard } from '../scene/Card.tsx';
import { Dialog, Slider, Toggle } from './bits.tsx';

const SAMPLE = parseCards('As Kh Qc Jd');

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const settings = useSettings();
  return (
    <Dialog title="Settings" onClose={onClose}>
      <Toggle label="Sound" checked={!settings.muted} onChange={(on) => updateSettings({ muted: !on })} />
      <Slider label="Effects" value={settings.effects} onChange={(effects) => updateSettings({ effects })} />
      <Slider label="Music" value={settings.music} onChange={(music) => updateSettings({ music })} />
      <Toggle
        label="Four-colour deck"
        hint="Clubs turn green and diamonds turn blue, so no two suits look alike."
        checked={settings.deck === 'four'}
        onChange={(on) => updateSettings({ deck: on ? 'four' : 'two' })}
      />
      <div className="sample-cards">{SAMPLE.map((card) => <MiniCard key={card} card={card} />)}</div>
      <Toggle
        label="Calm picture"
        hint="No camera moves, flashes or swaying. Cards and chips appear in place."
        checked={settings.motion === 'calm'}
        onChange={(on) => updateSettings({ motion: on ? 'calm' : 'full' })}
      />
    </Dialog>
  );
}
