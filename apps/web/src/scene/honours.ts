import type { Venue } from '@poker/protocol';
import type { Point } from './layout.ts';
import { between, glow, many, type Painter, TURN } from './Painting.tsx';

/** Where the winner sits. Everything gathers there. Without a winner it just drifts through the room. */
export interface Honour {
  goal: Point | null;
}

const CALM_MS = 1000 / 30;

/** Motes of light in the saloon. They fly to whoever wins the pot and circle around them. */
export const fireflies: Painter<Honour> = () => {
  const sprite = glow([[0, 'rgb(255 250 225)'], [0.1, 'rgb(255 220 130 / .95)'], [0.3, 'rgb(255 180 70 / .32)'], [1, 'rgb(255 160 50 / 0)']]);
  let flies: { x: number; y: number; vx: number; vy: number; phase: number; size: number; called: boolean }[] | null = null;

  return ({ context, width, height, time, passed, state: { goal } }) => {
    flies ??= many(32, (i) => ({
      x: Math.random() * width, y: height * between(0.3, 1), vx: 0, vy: 0, phase: between(0, TURN), size: between(4, 14), called: i % 5 !== 0,
    }));
    const seconds = time / 1000;
    context.globalCompositeOperation = 'lighter';
    flies.forEach((fly, i) => {
      const pulled = goal && fly.called;
      let ax = Math.sin(seconds * 0.7 + fly.phase) * 16;
      let ay = Math.cos(seconds * 0.9 + fly.phase * 2) * 12;
      if (pulled) {
        const turn = seconds * (1.5 + (i % 4) * 0.35) + fly.phase;
        const reach = 34 + (i % 7) * 13;
        ax = (goal.x + Math.cos(turn) * reach * 1.35 - fly.x) * 9;
        ay = (goal.y + Math.sin(turn) * reach * 0.75 - (i % 5) * 9 - fly.y) * 9;
      }
      const drag = Math.exp(-passed * (pulled ? 3.6 : 0.9));
      fly.vx = fly.vx * drag + ax * passed;
      fly.vy = fly.vy * drag + ay * passed;
      fly.x += fly.vx * passed;
      fly.y += fly.vy * passed;
      if (!goal) {
        if (fly.x > width + 30) fly.x = -30;
        if (fly.x < -30) fly.x = width + 30;
        if (fly.y > height + 30) fly.y = height * 0.1;
      }
      const blink = Math.max(0, Math.sin(seconds * (0.8 + (i % 3) * 0.4) + fly.phase * 3)) ** 2;
      context.globalAlpha = pulled ? 0.65 + blink * 0.35 : blink * 0.75;
      context.drawImage(sprite, fly.x - fly.size, fly.y - fly.size, fly.size * 2, fly.size * 2);
    });
    return goal ? 0 : CALM_MS;
  };
};

/** Sparks as from the wheels of a braking locomotive: they shoot up behind the winner, fall and burn out. */
const sparks: Painter<Honour> = () => {
  const ember = glow([[0, 'rgb(255 244 214)'], [0.16, 'rgb(255 190 92 / .9)'], [0.42, 'rgb(255 118 34 / .3)'], [1, 'rgb(255 80 10 / 0)']]);
  const flying: { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number }[] = [];
  let since = 0;
  let due = 0;

  return ({ context, height, passed, state: { goal } }) => {
    if (!goal) return CALM_MS;
    const scale = Math.max(0.6, height / 900);
    since += passed;
    // It starts with a shower, comes in two more waves and then glows on quietly.
    const waves = since < 0.5 ? 340 : since > 0.9 && since < 1.3 ? 200 : since > 1.8 && since < 2.1 ? 150 : 26;
    due += passed * waves;
    for (; due >= 1; due--) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const quiet = waves < 100;
      flying.push({
        x: goal.x + side * between(8, 74) * scale, y: goal.y + between(-6, 26) * scale,
        vx: side * between(10, quiet ? 90 : 420) * scale, vy: -between(quiet ? 60 : 160, quiet ? 260 : 640) * scale,
        age: 0, life: between(0.5, quiet ? 1.5 : 1.25), size: between(0.7, 2) * scale,
      });
    }
    context.globalCompositeOperation = 'lighter';
    context.lineCap = 'round';
    for (let i = flying.length - 1; i >= 0; i--) {
      const spark = flying[i]!;
      spark.age += passed;
      if (spark.age >= spark.life) {
        flying[i] = flying.at(-1)!;
        flying.pop();
        continue;
      }
      spark.vy += 760 * scale * passed;
      spark.vx *= Math.exp(-0.9 * passed);
      spark.x += spark.vx * passed;
      spark.y += spark.vy * passed;
      const u = spark.age / spark.life;
      context.globalAlpha = (1 - u) ** 0.8;
      context.strokeStyle = u < 0.3 ? '#fff1c9' : u < 0.65 ? '#ffb650' : '#ff6a24';
      context.lineWidth = spark.size;
      context.beginPath();
      context.moveTo(spark.x, spark.y);
      context.lineTo(spark.x - spark.vx * 0.035, spark.y - spark.vy * 0.035);
      context.stroke();
      const wide = spark.size * 9;
      context.globalAlpha = (1 - u) * 0.5;
      context.drawImage(ember, spark.x - wide / 2, spark.y - wide / 2, wide, wide);
    }
    return 0;
  };
};

/** A paper lantern with a flame inside, 100 wide. */
function lantern(paper: string, flame: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 200;
  const context = canvas.getContext('2d')!;
  const halo = context.createRadialGradient(100, 104, 20, 100, 104, 100);
  halo.addColorStop(0, `rgb(${flame} / .55)`);
  halo.addColorStop(0.5, `rgb(${flame} / .16)`);
  halo.addColorStop(1, `rgb(${flame} / 0)`);
  context.fillStyle = halo;
  context.fillRect(0, 0, 200, 200);
  const skin = context.createRadialGradient(100, 122, 4, 100, 100, 52);
  skin.addColorStop(0, '#fff6d8');
  skin.addColorStop(0.35, `rgb(${flame})`);
  skin.addColorStop(1, paper);
  context.fillStyle = skin;
  context.beginPath();
  context.moveTo(74, 60);
  context.bezierCurveTo(62, 78, 64, 118, 78, 140);
  context.lineTo(122, 140);
  context.bezierCurveTo(136, 118, 138, 78, 126, 60);
  context.quadraticCurveTo(100, 50, 74, 60);
  context.fill();
  context.strokeStyle = 'rgb(90 16 30 / .35)';
  context.lineWidth = 1.6;
  for (const bend of [-22, -8, 8, 22]) {
    context.beginPath();
    context.moveTo(100 + bend * 0.9, 56);
    context.quadraticCurveTo(100 + bend * 1.7, 100, 100 + bend * 0.85, 140);
    context.stroke();
  }
  context.fillStyle = '#5b1a22';
  context.fillRect(77, 138, 46, 5);
  return canvas;
}

/** Paper lanterns rise from the winner's seat into the evening, one after another. */
const lanterns: Painter<Honour> = () => {
  const kinds = [lantern('#e2475a', '255 150 84'), lantern('#f08a4b', '255 190 104'), lantern('#c43c86', '255 138 140')];
  let rising: { from: number; born: number; speed: number; size: number; phase: number; kind: number }[] | null = null;
  let clock = 0;

  return ({ context, height, passed, state: { goal } }) => {
    if (!goal) return CALM_MS;
    clock += passed;
    const scale = Math.max(0.6, height / 900);
    rising ??= many(20, (i) => ({
      from: ((i * 0.618) % 1) * 2 - 1, born: i * 0.085 + between(0, 0.1), speed: between(62, 118), size: between(26, 52), phase: between(0, TURN), kind: i % 3,
    }));
    for (const one of rising) {
      const age = clock - one.born;
      if (age <= 0) continue;
      const life = 4.6 * (90 / one.speed);
      if (age > life) {
        // After the first swarm only a few follow, so the table comes to rest again.
        Object.assign(one, { born: clock + between(0.4, 5), from: between(-1, 1) });
        continue;
      }
      const u = age / life;
      const x = goal.x + (one.from * (70 + 150 * u) + Math.sin(age * 1.1 + one.phase) * 14) * scale;
      const y = goal.y + (18 - one.speed * age * (1 + 0.9 * Math.exp(-age * 1.6))) * scale;
      const size = one.size * scale * (0.55 + 0.45 * Math.min(1, age / 0.7)) * 2;
      context.save();
      context.translate(x, y);
      context.rotate(Math.sin(age * 1.4 + one.phase) * 0.1);
      context.globalAlpha = Math.min(1, age / 0.25) * Math.min(1, (1 - u) / 0.35) * (0.9 + 0.1 * Math.sin(age * 9 + one.phase));
      context.drawImage(kinds[one.kind]!, -size / 2, -size / 2, size, size);
      context.restore();
    }
    return 0;
  };
};

/** One ice crystal, 100 wide. */
function crystal(twigs: readonly (readonly [at: number, long: number])[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d')!;
  context.translate(64, 64);
  context.lineCap = 'round';
  context.shadowColor = '#6fd0ff';
  context.shadowBlur = 9;
  context.strokeStyle = '#f4fcff';
  for (let arm = 0; arm < 6; arm++) {
    context.rotate(TURN / 6);
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(0, -48);
    context.stroke();
    context.lineWidth = 3;
    context.beginPath();
    for (const [at, long] of twigs) {
      for (const side of [-1, 1]) {
        context.moveTo(0, -at);
        context.lineTo(side * long * 0.87, -at - long * 0.5);
      }
    }
    context.stroke();
  }
  return canvas;
}

/** Ice crystals whirl around the winner, and glitter trickles down from them. */
const crystals: Painter<Honour> = () => {
  const kinds = [crystal([[16, 14], [30, 11]]), crystal([[24, 18]]), crystal([[12, 9], [24, 13], [36, 7]])];
  const dust = glow([[0, 'rgb(255 255 255)'], [0.16, 'rgb(190 236 255 / .9)'], [0.45, 'rgb(110 200 255 / .25)'], [1, 'rgb(90 170 255 / 0)']]);
  const ring = many(26, (i) => ({ phase: (i / 26) * TURN + between(-0.2, 0.2), reach: between(0.55, 1.35), size: between(9, 24), spin: between(-1.6, 1.6), lift: between(-1, 1), kind: i % 3 }));
  const glitter = many(60, () => ({ x: between(-1, 1), born: between(0, 2.4), size: between(3, 8), phase: between(0, TURN) }));
  let clock = 0;

  return ({ context, height, passed, state: { goal } }) => {
    if (!goal) return CALM_MS;
    clock += passed;
    const scale = Math.max(0.6, height / 900);
    // They come in from far out, tighten around the winner and then turn slower and slower.
    const arrive = 1 - Math.exp(-clock * 2.1);
    const angle = 4.2 * (1 - Math.exp(-clock * 0.55)) + clock * 0.42;
    context.globalCompositeOperation = 'lighter';
    for (const { x, born, size, phase } of glitter) {
      const age = (clock - born) % 2.4;
      if (clock < born) continue;
      const u = age / 2.4;
      const [px, py] = [goal.x + (x * 118 + Math.sin(age * 2 + phase) * 9) * scale, goal.y + (-52 + 128 * u) * scale];
      context.globalAlpha = Math.sin(u * Math.PI) * (0.35 + 0.65 * Math.max(0, Math.sin(clock * 7 + phase)));
      context.drawImage(dust, px - size * scale, py - size * scale, size * 2 * scale, size * 2 * scale);
    }
    for (const { phase, reach, size, spin, lift, kind } of ring) {
      const turn = phase + angle * (1.5 - reach * 0.4);
      const far = (reach * 92 + (1 - arrive) * 420) * scale;
      const depth = Math.sin(turn);
      const wide = size * scale * (1 + 0.3 * depth) * 1.28;
      context.save();
      context.translate(goal.x + Math.cos(turn) * far * 1.25, goal.y + (depth * far * 0.42 + lift * 26 * scale + Math.sin(clock * 1.3 + phase) * 6 * scale));
      context.rotate(clock * spin + phase);
      context.globalAlpha = arrive * (0.55 + 0.35 * depth);
      context.drawImage(kinds[kind]!, -wide / 2, -wide / 2, wide, wide);
      context.restore();
    }
    return 0;
  };
};

export const HONOURS: Record<Venue, Painter<Honour>> = { saloon: fireflies, train: sparks, riverboat: lanterns, lodge: crystals };
