import { useEffect, useRef } from 'react';
import { seeded } from './sky.ts';

interface Props {
  /** How visible the stars are, from 0 to 1. */
  stars: number;
  storm: boolean;
  /** Turns off twinkling, shooting stars and lightning. */
  still: boolean;
  onThunder: () => void;
}

interface Bolt {
  points: [number, number][];
  branches: [number, number][][];
  born: number;
}

const STAR_COUNT = 190;
const FRAME_MS = 1000 / 24;

function jagged(from: [number, number], to: [number, number], spread: number): [number, number][] {
  let points: [number, number][] = [from, to];
  for (let round = 0, offset = spread; round < 5; round++, offset *= 0.52) {
    const next: [number, number][] = [];
    points.forEach((point, i) => {
      next.push(point);
      const after = points[i + 1];
      if (after) next.push([(point[0] + after[0]) / 2 + (Math.random() - 0.5) * offset, (point[1] + after[1]) / 2 + (Math.random() - 0.5) * offset * 0.35]);
    });
    points = next;
  }
  return points;
}

/** Stars, the odd shooting star, and lightning while the storm is up. */
export function SkyCanvas({ stars, storm, still, onThunder }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ stars, storm, onThunder });
  useEffect(() => {
    latest.current = { stars, storm, onThunder };
  });

  // A still picture is drawn once, so it has to be drawn again when the stars change.
  const drawnFor = still ? stars : 0;
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context) return;
    const random = seeded(5);
    const field = Array.from({ length: STAR_COUNT }, () => ({
      x: random(), y: random() ** 1.25, size: 0.5 + random() ** 5 * 1.7, phase: random() * 6.28, speed: 0.5 + random() * 1.8, warm: random() > 0.75,
    }));

    let width = 0;
    let height = 0;
    const resize = () => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      width = element.clientWidth;
      height = element.clientHeight;
      element.width = width * ratio;
      element.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    resize();
    const observer = new ResizeObserver(() => {
      resize();
      if (still) draw(0);
    });
    observer.observe(element);

    let visible = latest.current.stars;
    let comet: { x: number; y: number; born: number } | null = null;
    let nextComet = 9000 + Math.random() * 15_000;
    let bolt: Bolt | null = null;
    let nextBolt = 0;

    const line = (points: [number, number][], thick: number, alpha: number, color: string) => {
      context.strokeStyle = color;
      context.globalAlpha = alpha;
      context.lineWidth = thick;
      context.beginPath();
      points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.stroke();
    };

    const draw = (time: number) => {
      const state = latest.current;
      visible += ((state.storm ? state.stars * 0.15 : state.stars) - visible) * (still ? 1 : 0.03);
      context.clearRect(0, 0, width, height);
      if (visible > 0.02) {
        for (const star of field) {
          const twinkle = still ? 0.8 : 0.62 + 0.38 * Math.sin(time * 0.001 * star.speed + star.phase);
          context.globalAlpha = visible * twinkle * (1 - star.y * 0.7);
          context.fillStyle = star.warm ? '#ffe3c0' : '#eef0ff';
          context.beginPath();
          context.arc(star.x * width, star.y * height, star.size, 0, 6.2832);
          context.fill();
        }
      }
      if (still) return;

      if (time > nextComet && visible > 0.35) {
        comet = { x: (0.1 + Math.random() * 0.5) * width, y: Math.random() * height * 0.25, born: time };
        nextComet = time + 14_000 + Math.random() * 26_000;
      }
      if (comet) {
        const age = (time - comet.born) / 900;
        if (age >= 1) comet = null;
        else {
          const [x, y] = [comet.x + age * width * 0.26, comet.y + age * height * 0.2];
          const tail = context.createLinearGradient(x, y, x - width * 0.09, y - height * 0.07);
          tail.addColorStop(0, '#fffaf0');
          tail.addColorStop(1, 'rgba(255, 240, 220, 0)');
          context.globalAlpha = Math.sin(age * Math.PI) * visible;
          context.strokeStyle = tail;
          context.lineWidth = 2;
          context.beginPath();
          context.moveTo(x, y);
          context.lineTo(x - width * 0.09, y - height * 0.07);
          context.stroke();
        }
      }

      if (state.storm && time > nextBolt) {
        if (nextBolt > 0) {
          const start: [number, number] = [(0.08 + Math.random() * 0.84) * width, height * (0.1 + Math.random() * 0.2)];
          const end: [number, number] = [start[0] + (Math.random() - 0.5) * width * 0.16, height * 1.02];
          const points = jagged(start, end, height * 0.3);
          const branches = [0.3, 0.55].map((part) => {
            const from = points[Math.floor(points.length * part)]!;
            return jagged(from, [from[0] + (Math.random() - 0.5) * width * 0.14, from[1] + height * 0.25], height * 0.13);
          });
          bolt = { points, branches, born: time };
          state.onThunder();
        }
        nextBolt = time + (nextBolt === 0 ? 900 : 2600 + Math.random() * 4200);
      }
      if (!state.storm) nextBolt = 0;
      if (bolt) {
        const age = time - bolt.born;
        const light = age < 90 ? 1 : age < 150 ? 0.15 : age < 260 ? 0.8 : Math.max(0, 0.8 - (age - 260) / 380);
        if (light <= 0) bolt = null;
        else {
          context.lineJoin = 'round';
          line(bolt.points, 16, light * 0.1, '#b9a6ff');
          line(bolt.points, 6, light * 0.3, '#d9ccff');
          line(bolt.points, 2.2, light, '#fffaff');
          for (const branch of bolt.branches) line(branch, 1.1, light * 0.7, '#eee6ff');
        }
      }
      context.globalAlpha = 1;
    };

    if (still) {
      draw(0);
      return () => observer.disconnect();
    }
    let frame = 0;
    let last = 0;
    const loop = (time: number) => {
      frame = requestAnimationFrame(loop);
      if (time - last < FRAME_MS && !bolt) return;
      last = time;
      draw(time);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [still, drawnFor]);

  return <canvas ref={canvas} className="sky-canvas" aria-hidden />;
}
