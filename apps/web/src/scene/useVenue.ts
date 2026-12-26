import type { Venue } from '@poker/protocol';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LOOKS, prepare } from './venues.ts';

interface Layer {
  id: number;
  venue: Venue;
  /** Set up but not to be seen yet. */
  waiting?: boolean;
}

/** The lamps go down and light gathers on the table for this long, and then the new place bursts out of it. */
export const GATHER_SECONDS = 1.9;
/** By then the light of the new place has crossed most of the table. */
const REDRESS_MS = 480;
/** Nobody waits longer than this for a picture. */
const PATIENCE_MS = 6000;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Takes the picture from one place to the next. Once the new pictures are there, the old place goes dark. The new one
 * is set up on top of it and then shown, and the old one goes when it is covered. Cards and buttons change while the light passes over them.
 * @param onChange Called when the lamps go down.
 */
export function useVenue(venue: Venue, still: boolean, onChange: () => void) {
  const [layers, setLayers] = useState<readonly Layer[]>([{ id: 0, venue }]);
  const [worn, setWorn] = useState(venue);
  const [gathering, setGathering] = useState(false);
  const shown = useRef(venue);
  const notify = useRef(onChange);
  useEffect(() => {
    notify.current = onChange;
  });

  useEffect(() => {
    if (shown.current === venue) return;
    let current = true;
    const outdated = () => !current;
    const change = async () => {
      await Promise.race([prepare(LOOKS[venue]), wait(PATIENCE_MS)]);
      if (outdated()) return;
      if (!still) {
        notify.current();
        setGathering(true);
        setLayers((list) => [...list, { id: list.at(-1)!.id + 1, venue, waiting: true }]);
        await wait(GATHER_SECONDS * 1000);
        if (outdated()) return;
        setGathering(false);
      }
      shown.current = venue;
      setLayers((list) => (still ? [{ id: list.at(-1)!.id + 1, venue }] : list.map(({ id, venue: place }) => ({ id, venue: place }))));
      if (!still) await wait(REDRESS_MS);
      // Whoever changes it again in the meantime dresses the table, not this one.
      if (shown.current === venue) setWorn(venue);
    };
    void change();
    return () => {
      current = false;
      setGathering(false);
      setLayers((list) => (list.some((layer) => layer.waiting) ? list.filter((layer) => !layer.waiting) : list));
    };
  }, [venue, still]);

  // The colours of all buttons and signs hang on the page itself, so windows on top of the table have them too.
  useLayoutEffect(() => {
    document.documentElement.dataset.venue = worn;
  }, [worn]);
  useEffect(() => () => {
    delete document.documentElement.dataset.venue;
  }, []);

  const covered = useCallback((id: number) => setLayers((list) => list.filter((layer) => layer.id >= id)), []);
  // Without motion nothing announces that the old place is covered, so it is never there.
  return { layers: still ? layers.filter((layer) => !layer.waiting).slice(-1) : layers, worn, gathering, covered };
}
