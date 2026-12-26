import type { Venue } from '@poker/protocol';
import type { Cloth } from '@poker/protocol/collection';
import { memo, useLayoutEffect, useRef, useState } from 'react';
import { EMBLEMS } from './emblems.ts';
import { CARD_RATIO, type Layout } from './layout.ts';
import { drawRail } from './rail.ts';
import { type Look, pictureOf, prepare } from './venues.ts';
import { dressed } from './wardrobe.ts';

/** How much the table stands out from the floor: the height of its side, as a share of the rail. */
const SIDE = 0.62;
/** The window has to keep its size this long before the table is drawn again. */
const REST_MS = 120;

function oval(context: CanvasRenderingContext2D, { x, y, rx, ry }: Layout['table'], grow = 0, down = 0): void {
  context.beginPath();
  context.ellipse(x, y + down, rx + grow, ry + grow, 0, 0, Math.PI * 2);
}

/** A round light or shadow that is squeezed to the shape of the table. */
function pool(context: CanvasRenderingContext2D, { x, y, rx, ry }: Layout['table'], stops: readonly (readonly [number, string])[], reach: number, down = 0): void {
  context.save();
  context.translate(x, y + down);
  context.scale(1, ry / rx);
  const light = context.createRadialGradient(0, 0, 0, 0, 0, rx * reach);
  for (const [at, colour] of stops) light.addColorStop(at, colour);
  context.fillStyle = light;
  context.fillRect(-rx * 2, -rx * 2, rx * 4, rx * 4);
  context.restore();
}

function drawTable(context: CanvasRenderingContext2D, layout: Layout, look: Look, emblem: string, empty: boolean, ratio: number): void {
  const { table, unit, board, portrait, width, height } = layout;
  const { x, y, rx, ry, rail } = table;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);

  // It stands in the dark and has a side of polished wood.
  pool(context, { ...table, rx: rx + rail, ry: ry + rail }, [[0, '#000'], [0.8, 'rgb(0 0 0 / .95)'], [1, 'rgb(0 0 0 / 0)']], 1.2, rail * 1.1);
  const side = context.createLinearGradient(x - rx - rail, 0, x + rx + rail, 0);
  const [dark, wood] = look.rail.wood;
  for (const [at, colour] of [[0, dark], [0.2, wood], [0.36, dark], [0.5, wood], [0.64, dark], [0.8, wood], [1, dark]] as const) side.addColorStop(at, colour);
  oval(context, table, rail, rail * SIDE);
  context.fillStyle = side;
  context.fill();
  context.fillStyle = 'rgb(0 0 0 / .5)';
  context.fill();
  context.lineWidth = Math.max(1, 1.6 * unit);
  context.strokeStyle = look.rail.metal[1];
  context.globalAlpha = 0.34;
  context.stroke();
  context.globalAlpha = 1;
  oval(context, table, rail, rail * 0.14);
  context.fillStyle = 'rgb(0 0 0 / .72)';
  context.fill();

  // The cloth: dyed, woven and embroidered.
  context.save();
  oval(context, table, 1);
  context.clip();
  context.save();
  context.translate(x, y - ry * 0.1);
  context.scale(1, ry / rx);
  const dye = context.createRadialGradient(0, 0, 0, 0, 0, rx * 1.16);
  [0, 0.4, 0.74, 1].forEach((at, i) => dye.addColorStop(at, look.cloth[i]!));
  context.fillStyle = dye;
  context.fillRect(-rx * 2, -rx * 2, rx * 4, rx * 4);
  context.restore();
  const weave = pictureOf(look.weave.picture);
  if (weave) {
    const pattern = context.createPattern(weave, 'repeat')!;
    // The middle of a figure lies in the middle of the table.
    const size = (look.weave.size * unit * (portrait ? 0.62 : 1)) / weave.width;
    pattern.setTransform(new DOMMatrix([size, 0, 0, size, x, y]));
    context.globalCompositeOperation = 'soft-light';
    context.globalAlpha = 0.62;
    context.fillStyle = pattern;
    context.fillRect(x - rx - 1, y - ry - 1, rx * 2 + 2, ry * 2 + 2);
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
  }
  const thread = pictureOf(look.thread);
  if (thread) drawThread(context, layout, thread, empty);

  if (!empty) {
    for (const slot of board) {
      const [wide, high] = [slot.width - 4 * unit, slot.width * CARD_RATIO - 4 * unit];
      context.beginPath();
      context.roundRect(slot.x - wide / 2, slot.y - high / 2, wide, high, slot.width * 0.08);
      // The cloth is pressed in a little where the cards belong.
      context.fillStyle = 'rgb(0 0 0 / .2)';
      context.fill();
      context.strokeStyle = look.stitch;
      context.lineWidth = 1.2 * unit;
      context.lineCap = 'round';
      context.setLineDash([5 * unit, 4 * unit]);
      context.globalAlpha = 0.5;
      context.stroke();
      context.setLineDash([]);
    }
    context.globalAlpha = 1;
  }
  // The rail stands higher than the cloth and throws a shadow on it, more on the side of the lamps.
  pool(context, table, [[0.8, 'rgb(0 0 0 / 0)'], [0.93, 'rgb(0 0 0 / .2)'], [1, 'rgb(0 0 0 / .62)']], 1.004, 0);
  pool(context, table, [[0.86, 'rgb(0 0 0 / 0)'], [1, 'rgb(0 0 0 / .4)']], 1.02, rail * 0.24);
  context.restore();

  drawRail(context, layout, { ...look.rail, emblem }, ratio);
}

/** The part of the embroidery inside its border: an oval, and the ends of the ornament that reach out of it sideways. */
function middle(cloth: CanvasRenderingContext2D, wide: number, high: number): void {
  cloth.beginPath();
  cloth.ellipse(0, 0, wide * 0.376, high * 0.376, 0, 0, Math.PI * 2);
  cloth.rect(wide * -0.45, high * -0.06, wide * 0.9, high * 0.12);
}

/**
 * Gold on black, so only the threads add their light. The border follows the table and the crest in the middle keeps its
 * own shape. On a phone the oval stands upright and only the border fits.
 */
function drawThread(context: CanvasRenderingContext2D, { table: { x, y, rx, ry }, unit, portrait, pot }: Layout, thread: HTMLImageElement, empty: boolean): void {
  const layer = document.createElement('canvas');
  const [wide, high] = portrait ? [ry * 2 * 0.86, rx * 2 * 0.84] : [rx * 2 * 0.83, ry * 2 * 0.79];
  const sharp = Math.min(2, thread.width / wide);
  layer.width = Math.ceil(wide * sharp);
  layer.height = Math.ceil(high * sharp);
  const cloth = layer.getContext('2d')!;
  cloth.scale(sharp, sharp);
  cloth.translate(wide / 2, high / 2);
  cloth.globalAlpha = 0.9;
  cloth.drawImage(thread, -wide / 2, -high / 2, wide, high);
  cloth.globalAlpha = 1;
  middle(cloth, wide, high);
  cloth.fillStyle = '#000';
  cloth.fill();
  if (!empty && !portrait) {
    const size = Math.min(wide / thread.width, high / thread.height);
    const [across, down] = [thread.width * size, thread.height * size];
    middle(cloth, across, down);
    cloth.clip();
    // It steps back behind the cards and words in the middle, the border keeps its shine.
    cloth.globalAlpha = 0.42;
    cloth.drawImage(thread, -across / 2, -down / 2, across, down);
  }
  context.save();
  context.translate(x, y);
  if (portrait) context.rotate(Math.PI / 2);
  context.globalCompositeOperation = 'screen';
  context.globalAlpha = 0.62;
  context.drawImage(layer, -wide / 2, -high / 2, wide, high);
  context.restore();
  if (empty || portrait) return;
  // Words about the pot have to be easy to read.
  context.save();
  context.translate(pot.x, pot.y);
  context.scale(1, 0.3);
  const rest = context.createRadialGradient(0, 0, 0, 0, 0, 150 * unit);
  rest.addColorStop(0, 'rgb(0 0 0 / .5)');
  rest.addColorStop(1, 'rgb(0 0 0 / 0)');
  context.fillStyle = rest;
  context.fillRect(-150 * unit, -150 * unit, 300 * unit, 300 * unit);
  context.restore();
}

/** Leaves the old cloth on the table for a moment, and it fades away above the new one. */
function liftOff(table: HTMLCanvasElement): void {
  const old = table.cloneNode() as HTMLCanvasElement;
  old.getContext('2d')?.drawImage(table, 0, 0);
  old.classList.add('table-old');
  old.addEventListener('animationend', () => old.remove());
  table.after(old);
}

/** The table itself. The playing surface and the rail share the same ellipse as the seats. */
export const TableTop = memo(function TableTop({ venue, cloth, layout, empty, still }: { venue: Venue; cloth: Cloth; layout: Layout; empty: boolean; still: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const wanted = dressed(venue, cloth);
  // Another cloth only comes onto the table once its picture is there.
  const [look, setLook] = useState(wanted);
  const [ready, setReady] = useState(() => pictureOf(wanted.thread) !== null);
  const drawn = useRef<{ look: Look; layout: Layout; empty: boolean; ready: boolean }>(null);

  useLayoutEffect(() => {
    if (ready && look === wanted) return;
    let current = true;
    void prepare(wanted).then(() => {
      if (!current) return;
      setLook(wanted);
      setReady(true);
    });
    return () => {
      current = false;
    };
  }, [wanted, look, ready]);

  useLayoutEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context) return;
    const draw = () => {
      if (!still && drawn.current?.ready && drawn.current.look !== look) liftOff(element);
      // The fine lines of the rail need more than one dot per pixel, unless the window is huge.
      const ratio = Math.min(2, Math.max(window.devicePixelRatio || 1, 3840 / layout.width));
      element.width = layout.width * ratio;
      element.height = layout.height * ratio;
      drawTable(context, layout, look, EMBLEMS[venue], empty, ratio);
      drawn.current = { look, layout, empty, ready };
    };
    // While someone drags the window, the last picture stretches along. It is drawn again once the window rests.
    const last = drawn.current;
    if (last && last.layout !== layout && last.empty === empty && last.look === look && last.ready === ready) {
      const rest = setTimeout(draw, REST_MS);
      return () => clearTimeout(rest);
    }
    draw();
  }, [venue, look, layout, empty, ready, still]);

  return <canvas ref={canvas} className="table-top" style={{ width: layout.width, height: layout.height }} aria-hidden />;
});
