import type { Mask } from '@poker/protocol/collection';
import { motion, useSpring, useTransform } from 'motion/react';
import { type CSSProperties, type PointerEvent, type ReactNode, useEffect } from 'react';
import { Figure } from '../scene/Figure.tsx';

/** Words come out from behind the figure fast and settle slowly. */
const GLIDE = [0.16, 0.9, 0.24, 1] as const;

/** A masked figure on a painted canvas, with room for two giant words behind it. */
export function Stage({ mask, view, act, still, children }: {
  mask: Mask;
  /** What stands around the figure, and which pair of words that goes with. home.css has a layout for each. */
  view: string;
  act: 'face' | 'play' | null;
  still: boolean;
  children: ReactNode;
}) {
  const { drift, aim } = useDrift(still);
  return (
    <motion.div className="stage" data-view={view} data-act={act ?? undefined} style={{ '--drift': drift.words } as Record<string, unknown>} onPointerMove={aim}>
      <div className="canvas" />
      <motion.div className="figure" aria-hidden style={{ x: drift.x, y: drift.y }}><Figure mask={mask} /></motion.div>
      <div className="dusk" />
      {children}
    </motion.div>
  );
}

/** The figure and the words drift apart a little with the pointer, which gives the picture depth. */
function useDrift(still: boolean) {
  const spring = { stiffness: 60, damping: 18 };
  const across = useSpring(0, spring);
  const down = useSpring(0, spring);
  const x = useTransform(across, (value) => value * 9);
  const y = useTransform(down, (value) => value * 5);
  const words = useTransform(across, (value) => `${value * -7}px`);
  useEffect(() => {
    if (!still) return;
    across.jump(0);
    down.jump(0);
  }, [still, across, down]);
  const aim = (event: PointerEvent) => {
    if (still || event.pointerType !== 'mouse') return;
    across.set((event.clientX / window.innerWidth) * 2 - 1);
    down.set(Math.max(0, (event.clientY / window.innerHeight) * 2 - 1));
  };
  return { drift: { x, y, words }, aim };
}

/** One of the two giant words. It slides out from behind the figure, and those that lead somewhere can be clicked. */
export function Word({ from, wait, label, onClick, children }: {
  from: 'left' | 'right';
  /** Seconds before it comes out. */
  wait: number;
  label?: string;
  onClick?: (() => void) | undefined;
  children: ReactNode;
}) {
  const hidden = { x: from === 'left' ? '46%' : '-46%', opacity: 0 };
  const motions = {
    className: 'word',
    initial: hidden,
    animate: { x: '0%', opacity: 1 },
    exit: { ...hidden, transition: { duration: 0.24, ease: [0.5, 0, 0.8, 0.4] } },
    transition: { duration: 0.82, ease: GLIDE, delay: wait, opacity: { duration: 0.28, delay: wait } },
  } as const;
  if (!label) return <motion.span {...motions} aria-hidden>{children}</motion.span>;
  if (!onClick) return <motion.h2 {...motions} aria-label={label}>{children}</motion.h2>;
  return <motion.button {...motions} type="button" aria-label={label} onClick={onClick}>{children}</motion.button>;
}

/** What belongs to a word, or to the figure. */
export function Part({ wait, className = 'part', children }: { wait: number; className?: string; children: ReactNode }) {
  return (
    <motion.div
      className={className} initial={{ opacity: 0 }} exit={{ opacity: 0, transition: { duration: 0.16 } }}
      animate={{ opacity: 1, transition: { duration: 0.4, delay: wait } }}
    >
      {children}
    </motion.div>
  );
}

/** Roughly how much room a word takes, counted in ordinary letters. */
const room = (word: string): number => Array.from(word, (letter) => (/[mwMW]/.test(letter) ? 1.7 : /[ijl1.]/.test(letter) ? 0.7 : /[A-Z]/.test(letter) ? 1.3 : 1)).reduce((sum, one) => sum + one, 0);

/** Who won and that they did, as big as the space allows: below each other on a wide screen, in one line on a phone. */
export const fit = (who: string, wins: string): CSSProperties => ({
  '--fit-stack': Math.min(1, 6 / Math.max(room(who), room(wins))),
  '--fit-line': Math.min(1, 8 / (room(who) + room(wins) + 0.5)),
}) as CSSProperties;
