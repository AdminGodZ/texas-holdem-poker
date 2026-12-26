import type { Mask } from '@poker/protocol/collection';
import { maskPicture } from './wardrobe.ts';

/** One of the masked strangers in a round metal frame. */
export function Portrait({ mask, large = false }: { mask: Mask; large?: boolean }) {
  return (
    <span className="portrait" aria-hidden>
      <span style={{ backgroundImage: `url(${maskPicture(mask, large)})` }} />
    </span>
  );
}
