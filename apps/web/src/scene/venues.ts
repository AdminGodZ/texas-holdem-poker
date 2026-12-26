import type { Venue } from '@poker/protocol';
import boatRoom from './art/boat-room.webp';
import boatShore from './art/boat-shore.webp';
import lodgePeaks from './art/lodge-peaks.webp';
import lodgeRoom from './art/lodge-room.webp';
import saloonRoom from './art/room.webp';
import lodgeThread from './art/table-lodge-thread.webp';
import lodgeWeave from './art/table-lodge-weave.webp';
import boatThread from './art/table-riverboat-thread.webp';
import boatWeave from './art/table-riverboat-weave.webp';
import saloonThread from './art/table-saloon-thread.webp';
import saloonWeave from './art/table-saloon-weave.webp';
import trainThread from './art/table-train-thread.webp';
import trainWeave from './art/table-train-weave.webp';
import trainLand from './art/train-land.webp';
import trainNear from './art/train-near.webp';
import trainRoom from './art/train-room.webp';
import trainSky from './art/train-sky.webp';
import type { RailLook } from './rail.ts';

/** Everything about a place that CSS cannot reach: pictures, the table and the light of its effects. */
export interface Look {
  room: string;
  /** What passes by or stands outside the windows, the furthest first. The saloon has it painted into the room. */
  outside: { name: string; picture: string }[];
  /** From the middle of the cloth to its edge. */
  cloth: [string, string, string, string];
  /** The pattern woven into the cloth, in grey. The size is the width of one tile on a table of normal size. */
  weave: { picture: string; size: number };
  /** The embroidery, on black. */
  thread: string;
  stitch: string;
  rail: Omit<RailLook, 'emblem'>;
  back: {
    from: string;
    to: string;
    line: string;
    medallion: string;
    pattern: 'lozenges' | 'rays' | 'scales' | 'stars';
    /** A colour that runs across in between. */
    through?: string;
  };
  /** The light of the last two board cards: numbers for dust and for the cloth it falls on, colours for lines from the edge to the core. */
  light: { dust: string; lines: [string, string, string, string]; air: string; cloth: string };
}

export const LOOKS: Record<Venue, Look> = {
  saloon: {
    room: saloonRoom,
    outside: [],
    cloth: ['#17634c', '#0f4e3d', '#07312a', '#021613'],
    weave: { picture: saloonWeave, size: 250 },
    thread: saloonThread,
    stitch: '#e9b765',
    rail: { leather: ['#120806', '#7a4027'], wood: ['#3a130a', '#8f441d', '#d98a45'], metal: ['#6b3c12', '#ffdf92'], lamp: '#ffd9a0' },
    back: { from: '#c72728', to: '#570713', line: '#ffd175', medallion: '#7a0b17', pattern: 'lozenges' },
    light: { dust: '255 214 138', lines: ['#ff9f33', '#ffb04a', '#ffcf7c', '#fff6da'], air: '#fff3d8', cloth: '214 255 226' },
  },
  train: {
    room: trainRoom,
    outside: [{ name: 'sky', picture: trainSky }, { name: 'land', picture: trainLand }, { name: 'near', picture: trainNear }],
    cloth: ['#861d30', '#661324', '#3d0a16', '#190408'],
    weave: { picture: trainWeave, size: 250 },
    thread: trainThread,
    stitch: '#f0b65c',
    rail: { leather: ['#070505', '#54413a'], wood: ['#2a0c06', '#7a2f14', '#c8742f'], metal: ['#6e4212', '#ffd67e'], lamp: '#ffcf94' },
    back: { from: '#21467a', to: '#081428', line: '#f6c46c', medallion: '#5c1120', pattern: 'rays' },
    light: { dust: '255 190 104', lines: ['#ff7a1f', '#ff9a3d', '#ffc873', '#fff2d2'], air: '#ffeeda', cloth: '255 214 206' },
  },
  riverboat: {
    room: boatRoom,
    outside: [{ name: 'shore', picture: boatShore }],
    cloth: ['#55318f', '#3f2570', '#271548', '#0f0820'],
    weave: { picture: boatWeave, size: 240 },
    thread: boatThread,
    stitch: '#f6b49a',
    rail: { leather: ['#0f0610', '#7d2f57'], wood: ['#35100f', '#8a3a33', '#dc8f6e'], metal: ['#854338', '#ffd3b8'], lamp: '#ffc4b4' },
    back: { from: '#12808a', to: '#06323f', line: '#ffc3a6', medallion: '#4b1f63', pattern: 'scales' },
    light: { dust: '255 178 150', lines: ['#ff4f7d', '#ff7d86', '#ffb39c', '#fff0e4'], air: '#ffe6e2', cloth: '232 214 255' },
  },
  lodge: {
    room: lodgeRoom,
    outside: [{ name: 'peaks', picture: lodgePeaks }],
    cloth: ['#245c8a', '#19476f', '#0d2a47', '#051221'],
    weave: { picture: lodgeWeave, size: 128 },
    thread: lodgeThread,
    stitch: '#c4def2',
    rail: { leather: ['#070b10', '#41576b'], wood: ['#1b1d20', '#55585c', '#a4a7a8'], metal: ['#40566b', '#f4fbff'], lamp: '#dcefff' },
    back: { from: '#12a585', to: '#43207c', through: '#173d78', line: '#e6f5ff', medallion: '#0c2146', pattern: 'stars' },
    light: { dust: '178 226 255', lines: ['#2f9dff', '#5cc0ff', '#a5e2ff', '#f3fcff'], air: '#e9f6ff', cloth: '210 236 255' },
  },
};

const pictures = new Map<string, { image: HTMLImageElement; ready: Promise<unknown>; done: boolean }>();

function fetchPicture(url: string): Promise<unknown> {
  const known = pictures.get(url);
  if (known) return known.ready;
  const image = new Image();
  image.src = url;
  const entry = { image, done: false, ready: Promise.resolve<unknown>(undefined) };
  entry.ready = image.decode().then(() => { entry.done = true; }, () => pictures.delete(url));
  pictures.set(url, entry);
  return entry.ready;
}

/** Resolves once all pictures of a place can be shown without a gap, or cannot be loaded at all. */
export function prepare(venue: Venue): Promise<unknown> {
  const { room, outside, weave, thread } = LOOKS[venue];
  return Promise.all([room, weave.picture, thread, ...outside.map((layer) => layer.picture)].map(fetchPicture));
}

/** A picture that is already there, for drawing on a canvas. */
export function pictureOf(url: string): HTMLImageElement | null {
  const known = pictures.get(url);
  return known?.done ? known.image : null;
}
