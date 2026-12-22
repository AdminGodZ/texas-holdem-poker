import { useEffect, useRef } from 'react';
import type { Point } from './layout.ts';

interface Props {
  /** Fireflies gather here while it is set. */
  goal: Point | null;
  /** Top edge of the particle field, as a share of the height. */
  horizon: number;
}

interface Fly {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  size: number;
  called: boolean;
}

function glowSprite(): HTMLCanvasElement {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 64;
  const context = sprite.getContext('2d')!;
  const light = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  light.addColorStop(0, 'rgba(255, 250, 225, 1)');
  light.addColorStop(0.1, 'rgba(255, 220, 130, .95)');
  light.addColorStop(0.3, 'rgba(255, 180, 70, .32)');
  light.addColorStop(1, 'rgba(255, 160, 50, 0)');
  context.fillStyle = light;
  context.fillRect(0, 0, 64, 64);
  return sprite;
}

/** Motes of light in the saloon. They gather around whoever wins the pot. */
export function Fireflies({ goal, horizon }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ goal, horizon });
  useEffect(() => {
    latest.current = { goal, horizon };
  });

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context) return;
    const sprite = glowSprite();
    let width = 0;
    let height = 0;
    const resize = () => {
      const ratio = Math.min(1.5, window.devicePixelRatio || 1);
      width = element.clientWidth;
      height = element.clientHeight;
      element.width = width * ratio;
      element.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);

    const count = 32;
    const flies = Array.from({ length: count }, (_, i): Fly => ({
      x: Math.random() * width, y: height * (0.3 + Math.random() * 0.7), vx: 0, vy: 0, phase: Math.random() * 6.28, size: 4 + Math.random() * 10, called: i % 5 !== 0,
    }));
    let frame = 0;
    let last = performance.now();

    const loop = (time: number) => {
      frame = requestAnimationFrame(loop);
      if (time - last < 1000 / (latest.current.goal ? 60 : 30)) return;
      const delta = Math.min(0.05, (time - last) / 1000);
      last = time;
      const state = latest.current;
      context.clearRect(0, 0, width, height);
      context.globalCompositeOperation = 'lighter';

      flies.forEach((fly, i) => {
        const seconds = time / 1000;
        let ax = Math.sin(seconds * 0.7 + fly.phase) * 16;
        let ay = Math.cos(seconds * 0.9 + fly.phase * 2) * 12;
        if (state.goal && fly.called) {
          const turn = seconds * (1.5 + (i % 4) * 0.35) + fly.phase;
          const reach = 34 + (i % 7) * 13;
          ax = (state.goal.x + Math.cos(turn) * reach * 1.35 - fly.x) * 9;
          ay = (state.goal.y + Math.sin(turn) * reach * 0.75 - (i % 5) * 9 - fly.y) * 9;
        } else if (fly.y < height * state.horizon) ay += 30;
        const drag = Math.exp(-delta * (state.goal && fly.called ? 3.6 : 0.9));
        fly.vx = fly.vx * drag + ax * delta;
        fly.vy = fly.vy * drag + ay * delta;
        fly.x += fly.vx * delta;
        fly.y += fly.vy * delta;
        if (!state.goal) {
          if (fly.x > width + 30) fly.x = -30;
          if (fly.x < -30) fly.x = width + 30;
          if (fly.y > height + 30) fly.y = height * (state.horizon + 0.1);
        }
        const blink = Math.max(0, Math.sin(seconds * (0.8 + (i % 3) * 0.4) + fly.phase * 3)) ** 2;
        context.globalAlpha = state.goal && fly.called ? 0.65 + blink * 0.35 : blink * 0.75;
        context.drawImage(sprite, fly.x - fly.size, fly.y - fly.size, fly.size * 2, fly.size * 2);
      });

      context.globalAlpha = 1;
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  return <canvas ref={canvas} className="fireflies" aria-hidden />;
}
