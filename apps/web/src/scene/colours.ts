import type { Mask } from '@poker/protocol/collection';
import { type CSSProperties, useLayoutEffect } from 'react';

/** What every face brings along: the colour of the canvas, of the shadows, and of the big words. */
const COLOURS: Record<Mask, readonly [field: string, deep: string, type: string]> = {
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


/** The colours of this face, for one part of the page. Goes together with the class `dyed`. */
export const dye = (mask: Mask): CSSProperties => {
  const [field, deep, type] = COLOURS[mask];
  return { '--field': field, '--deep': deep, '--type': type } as CSSProperties;
};

/** The whole page takes on the colours of this face. */
export function useDye(mask: Mask): void {
  useLayoutEffect(() => {
    const { style, dataset } = document.documentElement;
    for (const [name, colour] of Object.entries(dye(mask))) style.setProperty(name, colour as string);
    // Only a change of face is shown as a change. The first one is simply there.
    const frame = requestAnimationFrame(() => {
      dataset.dyed = '';
    });
    return () => cancelAnimationFrame(frame);
  }, [mask]);
}
