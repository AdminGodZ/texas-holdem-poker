import type { Earned } from '@poker/protocol';
import { FEATS, prizeOf } from '@poker/protocol/collection';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { featText, itemName } from '../i18n/collection.ts';
import { useText } from '../i18n/index.ts';
import { audio } from '../lib/audio.ts';
import { Trophy } from './Collection.tsx';
import { Gold } from './bits.tsx';

/** Long enough to read what it was for, and still over before the next hand gets interesting. */
const SHOWN_MS = { gold: 2600, feats: 4200, each: 1300 };

/** What the last hand was worth, once the chips have reached you. A feat gets a sign of its own, gold alone just a word. */
export function Rewards({ earned }: { earned: Earned | null }) {
  const t = useText();
  const [gone, setGone] = useState<Earned | null>(null);
  useEffect(() => {
    if (!earned) return;
    if (earned.feats.length > 0) audio.play('chips-win');
    const { length } = earned.feats;
    const timer = setTimeout(() => setGone(earned), length ? SHOWN_MS.feats + length * SHOWN_MS.each : SHOWN_MS.gold);
    return () => clearTimeout(timer);
  }, [earned]);
  const shown = earned === gone ? null : earned;
  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          key={shown.total} className="rewards" data-feats={shown.feats.length > 0 || undefined} role="status"
          initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.16, 0.7, 0.2, 1] } }} exit={{ opacity: 0, y: -10, transition: { duration: 0.4 } }}
        >
          {shown.feats.length === 0 ? <Gold plus amount={shown.gold} /> : shown.feats.toSorted((a, b) => FEATS[b] - FEATS[a]).map((feat) => {
            const prize = prizeOf(feat);
            return (
              <div key={feat}>
                <Trophy feat={feat} />
                <span>
                  <strong>{featText(feat, t.lang).name}</strong>
                  {prize && <small>{t.newItem(prize.kind, itemName(prize.kind, prize.item, t.lang))}</small>}
                </span>
                <Gold plus amount={FEATS[feat]} />
              </div>
            );
          })}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
