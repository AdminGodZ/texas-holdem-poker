import { animate } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useText } from '../i18n/index.ts';
import { useSettings } from '../lib/settings.ts';

/** A number of chips that runs up or down to its new value, so it is clear where the chips went. */
export function Count({ value, delay = 0 }: { value: number; delay?: number }) {
  const t = useText();
  const calm = useSettings().motion === 'calm';
  const [shown, setShown] = useState(value);
  const now = useRef(value);
  useEffect(() => {
    if (now.current === value) return;
    const run = animate(now.current, value, {
      delay, duration: calm ? 0 : 0.7, ease: 'easeOut',
      onUpdate: (next) => {
        now.current = next;
        setShown(Math.round(next));
      },
    });
    return () => run.stop();
  }, [value, delay, calm]);
  return <>{t.chips(shown)}</>;
}
