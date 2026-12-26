import type { Mask } from '@poker/protocol/collection';
import { maskPicture } from './wardrobe.ts';

/** One of the masked strangers, printed on a card. */
export function Portrait({ mask }: { mask: Mask }) {
  return (
    <span className="portrait" aria-hidden>
      <span style={{ backgroundImage: `url(${maskPicture(mask)})` }} />
    </span>
  );
}
