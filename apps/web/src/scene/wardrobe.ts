import type { Back, Cloth, Mask } from '@poker/protocol/collection';
import type { Venue } from '@poker/protocol';
import dragonThread from './art/table-dragon-thread.webp';
import rosesThread from './art/table-roses-thread.webp';
import royalThread from './art/table-royal-thread.webp';
import stormThread from './art/table-storm-thread.webp';
import { type Look, LOOKS } from './venues.ts';

/** Every picture is a file of its own, so only the ones that are shown have to be loaded. */
const byName = (files: Record<string, string>): Map<string, string> =>
  new Map(Object.entries(files).map(([file, url]) => [file.slice(file.lastIndexOf('/') + 1, -'.webp'.length), url]));

const MASKS = byName(import.meta.glob<string>('./art/masks/*.webp', { eager: true, import: 'default' }));
/** The same faces, big enough to fill a window. */
const FACES = byName(import.meta.glob<string>('./art/faces/*.webp', { eager: true, import: 'default' }));
/** The same people from head to belt, cut out, with two cards in their hand. */
const FIGURES = byName(import.meta.glob<string>('./art/figures/*.webp', { eager: true, import: 'default' }));
const BACKS = byName(import.meta.glob<string>('./art/backs/*.webp', { eager: true, import: 'default' }));

export const maskPicture = (mask: Mask, large: boolean): string => (large ? FACES : MASKS).get(mask) ?? '';
export const figurePicture = (mask: Mask): string => FIGURES.get(mask) ?? '';
export const backPicture = (back: Exclude<Back, 'scene'>): string => BACKS.get(back) ?? '';

type Drapes = Pick<Look, 'cloth' | 'thread' | 'stitch' | 'weave'>;

/** Cloths that look the same wherever the table stands. The rail around them always belongs to the place. */
const CLOTHS: Record<Exclude<Cloth, 'scene'>, Drapes> = {
  roses: { cloth: ['#5c1022', '#400b18', '#22060d', '#0c0205'], weave: LOOKS.riverboat.weave, thread: rosesThread, stitch: '#ffab94' },
  storm: { cloth: ['#12566a', '#0c3d4e', '#072531', '#020e14'], weave: LOOKS.lodge.weave, thread: stormThread, stitch: '#c4eef0' },
  royal: { cloth: ['#322b22', '#211c17', '#110e0c', '#040303'], weave: LOOKS.saloon.weave, thread: royalThread, stitch: '#f1c76a' },
  dragon: { cloth: ['#174a30', '#0f3422', '#081c13', '#020a06'], weave: LOOKS.train.weave, thread: dragonThread, stitch: '#ecca5e' },
};

const sets = new Map<string, Look>();

/** A place with this cloth on its table. Always the same object, so nothing is drawn again without a reason. */
export function dressed(venue: Venue, cloth: Cloth): Look {
  if (cloth === 'scene') return LOOKS[venue];
  const key = `${venue} ${cloth}`;
  const look = sets.get(key) ?? { ...LOOKS[venue], ...CLOTHS[cloth] };
  sets.set(key, look);
  return look;
}
