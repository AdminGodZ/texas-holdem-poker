import type { Mask } from '@poker/protocol/collection';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { figurePicture } from './wardrobe.ts';

/** What someone brings to the start page: the colour of the canvas, of the shadows, and of the giant words. */
export const COLOURS: Record<Mask, readonly [field: string, deep: string, type: string]> = {
  skull: ['#8c1524', '#2c050b', '#ffc9bd'],
  desert: ['#a05410', '#371904', '#ffe3b0'],
  wolf: ['#2a6a8c', '#071f2d', '#cdeaf7'],
  ember: ['#a53d10', '#2e0d03', '#ffd2a8'],
  oni: ['#0c6e6c', '#032423', '#b9f0e4'],
  white: ['#b32a48', '#380917', '#ffd3d6'],
  violet: ['#6a2aa0', '#210a38', '#e9ccff'],
  aviator: ['#0f6c95', '#04253a', '#c3ecff'],
  emerald: ['#17713f', '#042413', '#c8f3c9'],
  bone: ['#4f6227', '#161d07', '#e6f0b8'],
  scorpion: ['#9d4f1a', '#331606', '#ffdcb0'],
  frost: ['#2a6a9f', '#0a2440', '#d6efff'],
  snake: ['#357012', '#0e2303', '#dcf5a8'],
  gears: ['#8a5420', '#2a1504', '#f7d9a6'],
  raven: ['#4a2a8f', '#160a33', '#d8c9ff'],
  bear: ['#2f6a4a', '#0a2116', '#cbf0d4'],
  storm: ['#1d5b78', '#051b27', '#c2e6f4'],
  porcelain: ['#136d73', '#04282b', '#fff0c8'],
  thorns: ['#8a1030', '#29030d', '#ffc4cd'],
  leopard: ['#0c6f69', '#032a28', '#ffe0a6'],
  chrome: ['#a3186f', '#320422', '#ffcdee'],
  fire: ['#b8380e', '#380d02', '#ffd9a0'],
  spade: ['#96121f', '#2c0307', '#ffd79a'],
  eye: ['#a91a24', '#35050a', '#ffe0a8'],
  lion: ['#274f9c', '#081736', '#ffe09a'],
  dragon: ['#0d6b58', '#03231c', '#f3e0a0'],
  sun: ['#8a5e05', '#332103', '#fff0b8'],
};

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
