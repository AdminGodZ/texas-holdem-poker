import type { Mask } from '@poker/protocol/collection';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { figurePicture } from './wardrobe.ts';

/** Someone who steps in front of the words. The one before stays until the picture of the next one is there. */
export function Figure({ mask }: { mask: Mask }) {
  const [shown, setShown] = useState<Mask | null>(null);
  useEffect(() => {
    let current = true;
    const picture = new Image();
    picture.src = figurePicture(mask);
    const show = () => {
      if (current) setShown(mask);
    };
    picture.decode().then(show, show);
    return () => {
      current = false;
    };
  }, [mask]);

  return (
    <AnimatePresence>
      {shown && (
        <motion.img
          key={shown} src={figurePicture(shown)} alt=""
          initial={{ opacity: 0, y: '4%', scale: 1.03 }}
          animate={{ opacity: 1, y: '0%', scale: 1 }}
          exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.24, ease: 'easeIn' } }}
          transition={{ duration: 0.7, ease: [0.16, 0.9, 0.24, 1], opacity: { duration: 0.28 } }}
        />
      )}
    </AnimatePresence>
  );
}
