import type { Venue } from '@poker/protocol';
import { VENUES } from '@poker/protocol/options';
import { useText } from '../i18n/index.ts';
import lodge from '../scene/art/thumb-lodge.webp';
import riverboat from '../scene/art/thumb-riverboat.webp';
import saloon from '../scene/art/thumb-saloon.webp';
import train from '../scene/art/thumb-train.webp';
import { LOOKS, prepare } from '../scene/venues.ts';
import { Dialog, Icon } from './bits.tsx';

const PICTURES: Record<Venue, string> = { saloon, train, riverboat, lodge };

/** Everyone at the table may pick, and everyone moves along. The window closes at once, so nobody misses the change. */
export function SceneDialog({ venue, onPick, onClose }: { venue: Venue; onPick: (venue: Venue) => void; onClose: () => void }) {
  const t = useText();
  return (
    <Dialog wide title={t.scene} onClose={onClose}>
      <p className="dialog-intro">{t.sceneHint}</p>
      <div className="places">
        {VENUES.map((place) => {
          const { name, about } = t.venues[place];
          // Whoever reaches for a picture probably wants it, so it can start loading.
          const load = () => void prepare(LOOKS[place]);
          return (
            <button
              key={place} type="button" aria-label={name} aria-description={about} aria-pressed={place === venue} onPointerEnter={load} onFocus={load}
              onClick={() => {
                onClose();
                if (place !== venue) onPick(place);
              }}
            >
              <img src={PICTURES[place]} alt="" width={480} height={270} />
              <strong>{name}</strong>
              <small>{about}</small>
              {place === venue && <Icon name="check" />}
            </button>
          );
        })}
      </div>
    </Dialog>
  );
}
