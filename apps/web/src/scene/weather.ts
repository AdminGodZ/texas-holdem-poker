import type { Venue } from '@poker/protocol';
import { between, glow, many, type Painter, TURN } from './Painting.tsx';

/** What the sky needs to know. */
export interface Sky {
  /** Someone is all in. */
  storm: boolean;
  onThunder: () => void;
}

type Spot = [x: number, y: number];

const CALM_MS = 1000 / 24;
/** Where the painted water of the bayou begins, as a share of the height. */
const HORIZON = 0.57;

function jagged(from: Spot, to: Spot, spread: number): Spot[] {
  let points: Spot[] = [from, to];
  for (let round = 0, offset = spread; round < 5; round++, offset *= 0.52) {
    const next: Spot[] = [];
    points.forEach((point, i) => {
      next.push(point);
      const after = points[i + 1];
      if (after) next.push([(point[0] + after[0]) / 2 + (Math.random() - 0.5) * offset, (point[1] + after[1]) / 2 + (Math.random() - 0.5) * offset * 0.35]);
    });
    points = next;
  }
  return points;
}

function line(context: CanvasRenderingContext2D, points: readonly Spot[], thick: number, alpha: number, colour: string): void {
  context.strokeStyle = colour;
  context.globalAlpha = alpha;
  context.lineWidth = thick;
  context.beginPath();
  points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
  context.stroke();
}

/** Lightning flickers: bright, almost gone, bright again, and then it fades. */
const flicker = (age: number): number => (age < 90 ? 1 : age < 150 ? 0.15 : age < 260 ? 0.8 : Math.max(0, 0.8 - (age - 260) / 380));

/** The desert outside the saloon: stars, the odd shooting star, and lightning while the storm is up. */
const desert: Painter<Sky> = () => {
  const stars = many(90, () => ({
    x: Math.random(), y: Math.random() ** 1.25, size: 0.5 + Math.random() ** 5 * 1.7, phase: between(0, TURN), speed: between(0.5, 2.3), warm: Math.random() > 0.75,
  }));
  const clear = 0.42;
  let visible = clear;
  let comet: { x: number; y: number; born: number } | null = null;
  let nextComet = performance.now() + between(9000, 24_000);
  let bolt: { points: Spot[]; branches: Spot[][]; born: number } | null = null;
  let nextBolt = 0;

  return ({ context, width, height, time, state: { storm, onThunder } }) => {
    visible += ((storm ? 0.06 : clear) - visible) * 0.03;
    if (visible > 0.02) {
      for (const star of stars) {
        const twinkle = 0.62 + 0.38 * Math.sin(time * 0.001 * star.speed + star.phase);
        context.globalAlpha = visible * twinkle * (1 - star.y * 0.7);
        context.fillStyle = star.warm ? '#ffe3c0' : '#eef0ff';
        context.beginPath();
        context.arc(star.x * width, star.y * height, star.size, 0, TURN);
        context.fill();
      }
    }

    if (time > nextComet && visible > 0.35) {
      comet = { x: between(0.1, 0.6) * width, y: Math.random() * height * 0.25, born: time };
      nextComet = time + between(14_000, 40_000);
    }
    const flown = comet ? (time - comet.born) / 900 : 1;
    if (comet && flown < 1) {
      const [x, y] = [comet.x + flown * width * 0.26, comet.y + flown * height * 0.2];
      const tail = context.createLinearGradient(x, y, x - width * 0.09, y - height * 0.07);
      tail.addColorStop(0, '#fffaf0');
      tail.addColorStop(1, 'rgba(255, 240, 220, 0)');
      context.globalAlpha = Math.sin(flown * Math.PI) * visible;
      context.strokeStyle = tail;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x - width * 0.09, y - height * 0.07);
      context.stroke();
    } else comet = null;

    if (storm && time > nextBolt) {
      if (nextBolt > 0) {
        const start: Spot = [between(0.08, 0.92) * width, height * between(0.1, 0.3)];
        const points = jagged(start, [start[0] + between(-0.08, 0.08) * width, height * 1.02], height * 0.3);
        const branches = [0.3, 0.55].map((part) => {
          const from = points[Math.floor(points.length * part)]!;
          return jagged(from, [from[0] + between(-0.07, 0.07) * width, from[1] + height * 0.25], height * 0.13);
        });
        bolt = { points, branches, born: time };
        onThunder();
      }
      nextBolt = time + (nextBolt === 0 ? 900 : between(2600, 6800));
    }
    if (!storm) nextBolt = 0;
    const light = bolt ? flicker(time - bolt.born) : 0;
    if (bolt && light > 0) {
      context.lineJoin = 'round';
      line(context, bolt.points, 16, light * 0.1, '#b9a6ff');
      line(context, bolt.points, 6, light * 0.3, '#d9ccff');
      line(context, bolt.points, 2.2, light, '#fffaff');
      for (const branch of bolt.branches) line(context, branch, 1.1, light * 0.7, '#eee6ff');
    } else bolt = null;
    return bolt ? 0 : CALM_MS;
  };
};

/** Rain on the windows of the night train. When someone goes all in, it races into a tunnel and lamps fly past. */
const railway: Painter<Sky> = () => {
  const drops = many(84, (i) => ({ x: Math.random() * 1.4, y: Math.random(), speed: between(0.9, 1.5), depth: i % 3 }));
  const lamp = glow([[0, '#fffbe6'], [0.12, '#ffdc94'], [0.3, 'rgb(255 160 62 / .55)'], [0.62, 'rgb(255 112 30 / .14)'], [1, 'rgb(255 90 20 / 0)']], 128);
  const stones = many(70, () => ({ x: Math.random(), y: Math.random(), wide: between(0.02, 0.07), light: between(0.03, 0.1) }));
  /** Where the tunnel begins and ends, as a share of the width. Both edges rush past from right to left. */
  let from = 1;
  let to = 1;
  const every = 0.62;

  return ({ context, width, height, time, passed, state: { storm } }) => {
    const rush = passed * 3.4;
    if (storm) {
      if (to < 1) from = 1;
      to = 1;
      from = Math.max(0, from - rush);
    } else if (from < 1) {
      to -= rush;
      if (to <= 0) from = to = 1;
    }

    if (from > 0 || to < 1) {
      context.strokeStyle = '#bcd8f2';
      for (const depth of [0, 1, 2]) {
        const long = height * (0.05 + 0.035 * depth);
        context.globalAlpha = 0.1 + 0.08 * depth;
        context.lineWidth = 0.7 + 0.45 * depth;
        context.beginPath();
        for (const drop of drops) {
          if (drop.depth !== depth) continue;
          drop.y += passed * drop.speed * (0.8 + 0.35 * depth);
          drop.x -= passed * drop.speed * (0.3 + 0.13 * depth);
          if (drop.y > 1.1) {
            drop.y = -0.1;
            drop.x = Math.random() * 1.5;
          }
          const [x, y] = [drop.x * width, drop.y * height];
          context.moveTo(x, y);
          context.lineTo(x + long * 0.72, y - long);
        }
        context.stroke();
      }
    }
    if (from >= 1) return CALM_MS;

    const [left, right] = [from * width, to * width];
    context.save();
    context.beginPath();
    context.rect(left, 0, right - left, height);
    context.clip();
    context.fillStyle = '#080506';
    context.fillRect(left, 0, right - left, height);
    const seconds = time / 1000;
    context.fillStyle = '#b98a62';
    for (const { x, y, wide, light } of stones) {
      context.globalAlpha = light;
      context.fillRect(((((x - seconds * 1.9) % 1.1) + 1.1) % 1.1 - 0.1) * width, y * height, wide * width, 1.5);
    }
    context.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      // Three lamps are on their way at any time. Each leaves a long smear of light on the wall.
      const at = 1.25 - (((seconds / every + i) % 3) / 3) * 1.5;
      const [x, y, size] = [at * width, height * 0.3, height * 0.6];
      context.globalAlpha = 0.5;
      context.drawImage(lamp, x - size * 1.1, y - size * 0.32, size * 3.6, size * 0.64);
      context.globalAlpha = 1;
      context.drawImage(lamp, x - size * 0.7, y - size * 0.62, size * 1.4, size * 1.24);
    }
    context.restore();
    // The rim of the tunnel, made of stone.
    for (const edge of [left, right]) {
      if (edge <= 0 || edge >= width) continue;
      context.fillStyle = '#2b2422';
      context.fillRect(edge - width * 0.012, 0, width * 0.024, height);
    }
    return 0;
  };
};

/** Light on the water of the bayou, fireflies along the shore, and lightning far behind the clouds when someone is all in. */
const bayou: Painter<Sky> = () => {
  const glints = many(64, () => {
    const y = Math.random() ** 0.8;
    return { x: Math.random(), y: HORIZON + 0.02 + y * 0.36, wide: 0.006 + 0.02 * y * Math.random(), phase: between(0, TURN), speed: between(0.5, 1.5) };
  });
  const flies = many(18, () => ({ x: Math.random(), y: between(0.44, 0.72), phase: between(0, TURN), size: between(3, 6.5) }));
  const fly = glow([[0, '#fffde0'], [0.14, 'rgb(240 255 150 / .9)'], [0.4, 'rgb(190 235 90 / .25)'], [1, 'rgb(160 220 80 / 0)']]);
  const cloud = glow([[0, 'rgb(255 236 255 / .95)'], [0.22, 'rgb(240 176 255 / .5)'], [0.55, 'rgb(190 90 230 / .16)'], [1, 'rgb(150 60 210 / 0)']], 128);
  let flash: { x: number; y: number; size: number; points: Spot[] | null; born: number } | null = null;
  let nextFlash = 0;

  return ({ context, width, height, time, state: { storm, onThunder } }) => {
    const seconds = time / 1000;
    context.globalCompositeOperation = 'lighter';
    context.fillStyle = '#ffb9a0';
    for (const { x, y, wide, phase, speed } of glints) {
      const light = Math.max(0, Math.sin(seconds * speed + phase)) ** 5;
      if (light < 0.02) continue;
      context.globalAlpha = light * 0.55;
      context.beginPath();
      context.ellipse(x * width, y * height, wide * width * (0.5 + 0.5 * light), 1.1, 0, 0, TURN);
      context.fill();
    }
    for (const { x, y, phase, size } of flies) {
      const blink = Math.max(0, Math.sin(seconds * 0.9 + phase * 5)) ** 3;
      if (blink < 0.02) continue;
      const [px, py] = [(x + Math.sin(seconds * 0.16 + phase) * 0.03) * width, (y + Math.sin(seconds * 0.23 + phase * 2) * 0.03) * height];
      context.globalAlpha = blink;
      context.drawImage(fly, px - size, py - size, size * 2, size * 2);
    }

    if (storm && time > nextFlash) {
      if (nextFlash > 0) {
        const [x, y] = [between(0.06, 0.94), between(0.1, 0.34)];
        const strikes = Math.random() < 0.5;
        flash = { x, y, size: between(0.8, 1.4), born: time, points: strikes ? jagged([x * width, y * height], [(x + between(-0.05, 0.05)) * width, HORIZON * height], height * 0.2) : null };
        onThunder();
      }
      nextFlash = time + (nextFlash === 0 ? 700 : between(2400, 6000));
    }
    if (!storm) nextFlash = 0;
    const light = flash ? flicker((time - flash.born) * 0.8) : 0;
    if (flash && light > 0) {
      const [x, y, size] = [flash.x * width, flash.y * height, flash.size * height];
      context.globalAlpha = light;
      context.drawImage(cloud, x - size, y - size * 0.6, size * 2, size * 1.2);
      // The river shows it again, upside down and dimmer.
      context.globalAlpha = light * 0.4;
      context.drawImage(cloud, x - size * 0.8, (2 * HORIZON - flash.y) * height - size * 0.3, size * 1.6, size * 0.6);
      if (flash.points) {
        context.lineJoin = 'round';
        line(context, flash.points, 5, light * 0.3, '#ff9de0');
        line(context, flash.points, 1.6, light, '#fff4ff');
      }
    } else flash = null;
    return flash ? 0 : CALM_MS;
  };
};

/** The aurora is drawn small and then stretched over the sky, which leaves it as soft as it should be. */
const AURORA = { width: 240, height: 80 };

function curtain(stops: readonly (readonly [number, string])[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 96;
  const context = canvas.getContext('2d')!;
  const light = context.createLinearGradient(0, 0, 0, 96);
  for (const [at, colour] of stops) light.addColorStop(at, colour);
  context.fillStyle = light;
  context.fillRect(0, 0, 1, 96);
  return canvas;
}

/** Northern lights over the mountains and falling snow. When someone is all in, the sky catches fire and the wind picks up. */
const north: Painter<Sky> = () => {
  const veil = document.createElement('canvas');
  veil.width = AURORA.width;
  veil.height = AURORA.height;
  const sheet = veil.getContext('2d')!;
  const calm = curtain([[0, 'rgb(120 60 220 / 0)'], [0.3, 'rgb(84 70 236 / .26)'], [0.62, 'rgb(20 210 190 / .6)'], [0.88, 'rgb(70 255 160)'], [1, 'rgb(120 255 170 / 0)']]);
  const wild = curtain([[0, 'rgb(255 30 130 / 0)'], [0.24, 'rgb(255 36 150 / .55)'], [0.54, 'rgb(150 60 255 / .75)'], [0.86, 'rgb(60 255 190)'], [1, 'rgb(150 255 210 / 0)']]);
  const curtains = [
    { base: 0.5, sway: 0.13, waves: 2.1, tall: 0.46, light: 0.85, speed: 0.11, phase: 0 },
    { base: 0.4, sway: 0.1, waves: 3.2, tall: 0.36, light: 0.55, speed: -0.09, phase: 2.2 },
    { base: 0.62, sway: 0.08, waves: 1.5, tall: 0.3, light: 0.5, speed: 0.07, phase: 4.4 },
  ];
  const flakes = many(130, (i) => ({ x: Math.random(), y: Math.random(), size: between(0.7, 1.5) + (i % 5 === 0 ? 1.3 : 0), fall: between(0.05, 0.12), phase: between(0, TURN) }));
  let wind = 0;
  let clock = 20;

  return ({ context, width, height, time, passed, state: { storm } }) => {
    wind += ((storm ? 1 : 0) - wind) * Math.min(1, passed * 1.6);
    // The clock itself runs faster in a storm, so nothing jumps when it begins.
    clock += passed * (1 + 2.6 * wind);
    sheet.clearRect(0, 0, AURORA.width, AURORA.height);
    sheet.globalCompositeOperation = 'lighter';
    for (const { base, sway, waves, tall, light, speed, phase } of curtains) {
      for (let column = 0; column < AURORA.width; column += 1) {
        const u = column / AURORA.width;
        const t = clock * speed;
        const fold = Math.sin(u * waves * TURN + t * 3 + phase) + 0.45 * Math.sin(u * waves * 2.7 * TURN - t * 5 + phase * 2);
        const rays = 0.62 + 0.38 * Math.sin(u * 60 + fold * 5 + t * 9);
        const patches = 0.5 + 0.5 * Math.sin(u * 4.4 + t * 2.4 + phase * 1.7);
        const strength = light * rays * patches * (0.7 + 0.5 * wind);
        if (strength < 0.02) continue;
        const high = tall * (0.75 + 0.35 * patches + 0.25 * wind) * AURORA.height;
        const foot = (base + sway * fold * 0.6) * AURORA.height;
        sheet.globalAlpha = Math.min(1, strength * (1 - wind));
        if (wind < 0.99) sheet.drawImage(calm, column, foot - high, 1, high);
        sheet.globalAlpha = Math.min(1, strength * wind);
        if (wind > 0.01) sheet.drawImage(wild, column, foot - high, 1, high);
      }
    }
    context.globalCompositeOperation = 'lighter';
    context.imageSmoothingQuality = 'high';
    context.globalAlpha = 1;
    context.drawImage(veil, 0, 0, width, height * 0.66);
    context.globalAlpha = 0.25 + 0.55 * wind;
    context.drawImage(veil, 0, 0, width, height * 0.66);
    // The frozen lake mirrors it.
    context.globalAlpha = 0.16 + 0.12 * wind;
    context.save();
    context.translate(0, height * 1.02);
    context.scale(1, -1);
    context.drawImage(veil, 0, 0, width, height * 0.22);
    context.restore();

    context.globalCompositeOperation = 'source-over';
    context.fillStyle = '#f2f9ff';
    const seconds = time / 1000;
    const count = Math.round(flakes.length * (0.5 + 0.5 * wind));
    for (const { size, light } of [{ size: 0, light: 0.42 }, { size: 1.5, light: 0.75 }]) {
      context.globalAlpha = light;
      context.beginPath();
      for (const flake of flakes.slice(0, count)) {
        if (size ? flake.size < size : flake.size >= 1.5) continue;
        flake.y += passed * flake.fall * (1 + 1.7 * wind) * (flake.size > 1.5 ? 1.5 : 1);
        flake.x += passed * (Math.sin(seconds * 0.7 + flake.phase) * 0.008 - 0.006 - 0.24 * wind * (0.6 + flake.fall * 4));
        if (flake.y > 1.02) flake.y = -0.02;
        if (flake.x < -0.02) flake.x += 1.04;
        context.moveTo(flake.x * width + flake.size, flake.y * height);
        context.arc(flake.x * width, flake.y * height, flake.size, 0, TURN);
      }
      context.fill();
    }
    return wind > 0.02 ? 1000 / 40 : CALM_MS;
  };
};

export const WEATHER: Record<Venue, Painter<Sky>> = { saloon: desert, train: railway, riverboat: bayou, lodge: north };
