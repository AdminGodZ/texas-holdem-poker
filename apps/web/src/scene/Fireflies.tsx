import { useEffect, useRef } from 'react';
import type { Point } from './layout.ts';

interface Props {
  /** Fireflies gather here while it is set. */
  goal: Point | null;
  storm: boolean;
  /** Top edge of the grass, as a share of the height. */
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

interface Streak {
  x: number;
  y: number;
  speed: number;
  length: number;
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

/** Fireflies over the grass. They swarm around whoever wins the pot, and give way to dust in a storm. */
export function Fireflies({ goal, storm, horizon }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ goal, storm, horizon });
  useEffect(() => {
    latest.current = { goal, storm, horizon };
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

    const count = width < 700 ? 26 : 46;
    const flies = Array.from({ length: count }, (_, i): Fly => ({
      x: Math.random() * width, y: height * (0.3 + Math.random() * 0.7), vx: 0, vy: 0, phase: Math.random() * 6.28, size: 9 + Math.random() * 15, called: i % 5 !== 0,
    }));
    const dust = Array.from({ length: 34 }, (): Streak => ({
      x: Math.random() * width, y: Math.random() * height, speed: 700 + Math.random() * 900, length: 40 + Math.random() * 110,
    }));
    let gust = 0;
    let frame = 0;
    let last = performance.now();

    const loop = (time: number) => {
      frame = requestAnimationFrame(loop);
      const delta = Math.min(0.05, (time - last) / 1000);
      last = time;
      const state = latest.current;
      gust += ((state.storm ? 1 : 0) - gust) * delta * 1.6;
      context.clearRect(0, 0, width, height);
      context.globalCompositeOperation = 'lighter';

      flies.forEach((fly, i) => {
        const seconds = time / 1000;
        let ax = Math.sin(seconds * 0.7 + fly.phase) * 16 + gust * 70;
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
        context.globalAlpha = state.goal && fly.called ? 0.65 + blink * 0.35 : blink * 0.75 * (1 - gust * 0.7);
        context.drawImage(sprite, fly.x - fly.size, fly.y - fly.size, fly.size * 2, fly.size * 2);
      });

      context.globalCompositeOperation = 'source-over';
      if (gust > 0.03) {
        context.strokeStyle = '#ffd9b0';
        context.lineWidth = 1.2;
        for (const streak of dust) {
          streak.x += streak.speed * delta;
          if (streak.x > width + streak.length) {
            streak.x = -streak.length;
            streak.y = Math.random() * height;
          }
          context.globalAlpha = gust * 0.17;
          context.beginPath();
          context.moveTo(streak.x, streak.y);
          context.lineTo(streak.x - streak.length, streak.y - streak.length * 0.05);
          context.stroke();
        }
      }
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
