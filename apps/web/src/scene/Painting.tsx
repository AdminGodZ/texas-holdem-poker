import { useEffect, useRef } from 'react';
import { startLoop } from './loop.ts';

/** One moment of a moving picture. */
export interface Moment<State> {
  context: CanvasRenderingContext2D;
  width: number;
  height: number;
  /** Milliseconds, on the clock of the browser. */
  time: number;
  /** Seconds since the last picture. A window that was hidden for a while carries on where it was. */
  passed: number;
  state: State;
}

/** Sets a scene up once and then draws it again and again. Returns the milliseconds until the next picture is worth drawing. */
export type Painter<State> = () => (moment: Moment<State>) => number;

interface Props<State> {
  className: string;
  /** Must not change between renders. */
  painter: Painter<State>;
  state: State;
  /** Pixels per point of the screen, at most. Soft things need fewer. */
  sharp: number;
  /** Only one picture, for people who do not want anything to move. */
  still?: boolean;
}

export function Painting<State>({ className, painter, state, sharp, still = false }: Props<State>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  });

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context) return;
    let width = 0;
    let height = 0;
    let last = 0;
    let rest = 0;
    let draw: ReturnType<Painter<State>> | null = null;
    const show = (time: number) => {
      const passed = Math.min(0.05, (time - last) / 1000);
      last = time;
      context.clearRect(0, 0, width, height);
      draw ??= painter();
      rest = draw({ context, width, height, time, passed, state: latest.current });
      context.globalAlpha = 1;
      context.globalCompositeOperation = 'source-over';
    };
    const resize = () => {
      const ratio = Math.min(sharp, window.devicePixelRatio || 1);
      width = element.clientWidth;
      height = element.clientHeight;
      element.width = width * ratio;
      element.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (still && width > 0) show(20_000);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    const stop = still ? null : startLoop(show, () => rest);
    return () => {
      stop?.();
      observer.disconnect();
    };
  }, [painter, sharp, still]);

  return <canvas ref={canvas} className={className} aria-hidden />;
}

/** A soft round light. Drawing a finished picture is much cheaper than a new gradient for every spot. */
export function glow(stops: readonly (readonly [at: number, colour: string])[], size = 64): HTMLCanvasElement {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = size;
  const context = sprite.getContext('2d')!;
  const light = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, colour] of stops) light.addColorStop(at, colour);
  context.fillStyle = light;
  context.fillRect(0, 0, size, size);
  return sprite;
}

export const between = (low: number, high: number): number => low + Math.random() * (high - low);
export const many = <T,>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i));
export const TURN = Math.PI * 2;
