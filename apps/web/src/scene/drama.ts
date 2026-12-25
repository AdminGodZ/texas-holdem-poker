import type { Suit } from '@poker/engine';
import type { Blast } from './blast.ts';
import type { ChipTable } from './chips.ts';
import { CARD_RATIO, type Layout, type Point } from './layout.ts';
import { type Drama, impactOf } from './rhythm.ts';
import { type Flight, flightAt, Wave } from './wave.ts';

/**
 * The last two board cards. The turn is all light: it rises into a beam, spins, hangs there and snaps onto the
 * felt, where its suit lights up. The river is all wind: it is snatched off the deck, held up in the dark and
 * smashed down, and the air it drives across the table lifts every other card for a moment.
 * Everything starts in the same frame and shares one clock, so picture and sound meet at the impact.
 */

const ms = (seconds: number): number => seconds * 1000;

/** A moment in a movement, in seconds from the start. */
type Moment = Keyframe & { at: number };

/** Plays a movement that is written down in seconds. */
function play(element: Element | null | undefined, moments: Moment[], options: KeyframeAnimationOptions = {}): void {
  const total = moments.at(-1)!.at;
  element?.animate(moments.map(({ at, ...frame }) => ({ ...frame, offset: at / total })), { ...options, duration: ms(total) });
}

interface Pose {
  /** Pixels from the place on the board where the card ends up. */
  x: number;
  y: number;
  scale: number;
  tilt?: number;
  lean?: number;
  /** 180 is face down. */
  turned: number;
}

/** The card that is held up is drawn this much larger than it lies on the table, so it stays sharp up close. */
const CLOSE_UP = 4;
const pose = ({ x, y, scale, tilt = 0, lean = 0, turned }: Pose): string =>
  `translate(${x}px, ${y}px) scale(${scale / CLOSE_UP}) rotate(${tilt}deg) rotateX(${lean}deg) rotateY(${turned}deg)`;
const place = ({ x, y, scale }: Pose, grow = 1): string => `translate(${x}px, ${y}px) scale(${scale * grow})`;

interface Stage {
  /** The board card with all the light and shade around it. */
  root: Element;
  /** The card that lies on the table in the end. It only shows up at the impact. */
  card: Element;
  layout: Layout;
  slot: Point & { width: number };
  /** Where the card floats, seen from its place on the board. */
  hover: Pose;
  deck: Pose;
  impact: number;
  runout: boolean;
}

/** Held up in front of everyone, but the other board cards can still be read. */
function hoverAt({ width, height, portrait, unit }: Layout, slot: Point & { width: number }, share: number, most: number): Pose {
  const scale = Math.min(most, (height * share) / (slot.width * CARD_RATIO));
  // On a phone it also has to fit in when it is drawn back and larger for a moment.
  const x = portrait ? Math.min(0, width - 10 - slot.width * scale * 0.72 - slot.x) : 26 * unit;
  return { x, y: Math.min(-30 * unit, height * 0.3 - slot.y), scale, turned: 180 };
}

/** The large card is gone at the impact, and the one on the table takes the blow. */
function land({ root, card, impact }: Stage, flight: Moment[], bounce: Moment[]): void {
  play(root.querySelector('.card-held'), flight.map((moment) => ({ visibility: 'visible', ...moment })));
  play(card, [
    { at: 0, visibility: 'hidden' }, { at: impact - 0.001, visibility: 'hidden' },
    ...bounce.map((moment) => ({ visibility: 'visible', ...moment })),
  ]);
}

/** Rises into the light, spins one and a half times, hangs still for a breath and drops. */
function spin(stage: Stage): void {
  const { root, deck, hover, impact } = stage;
  const drop = impact - 0.14;
  const open = { ...hover, turned: 720 };
  land(stage, [
    { at: 0, transform: pose(deck), easing: 'cubic-bezier(.2,.7,.25,1)' },
    { at: 0.55, transform: pose({ ...hover, tilt: -4, lean: 8 }), easing: 'cubic-bezier(.35,0,.5,1)' },
    { at: 1.4, transform: pose({ ...open, scale: hover.scale * 1.04, tilt: 2 }), easing: 'ease-in-out' },
    { at: drop, transform: pose({ ...open, y: hover.y * 1.08, scale: hover.scale * 1.12, tilt: 0, lean: -6 }), easing: 'cubic-bezier(.6,0,1,.6)' },
    { at: impact, transform: pose({ x: 0, y: 0, scale: 1, turned: 720 }) },
  ], [
    { at: impact, transform: 'scale(1)', easing: 'ease-out' },
    { at: impact + 0.05, transform: 'scale(.94)', easing: 'ease-out' },
    { at: impact + 0.18, transform: 'scale(1.05)', easing: 'ease-in-out' },
    { at: impact + 0.36, transform: 'scale(1)' },
  ]);
  play(root.querySelector('.card-aura'), [
    { at: 0, opacity: 0, transform: place(deck) },
    { at: 0.55, opacity: 0.24, transform: place(hover) },
    { at: 0.95, opacity: 0.5, transform: place(hover, 1.06) },
    { at: drop, opacity: 0.4, transform: place(open, 1), easing: 'ease-in' },
    { at: impact, opacity: 0.6, transform: place({ ...open, x: 0, y: 0, scale: 1 }, 1), easing: 'ease-out' },
    { at: impact + 0.32, opacity: 0, transform: place({ ...open, x: 0, y: 0, scale: 1 }, 0.85) },
  ]);
  play(root.querySelector('.card-beam'), [
    { at: 0, opacity: 0, easing: 'ease-out' },
    { at: 0.5, opacity: 0.85 },
    { at: 0.93, opacity: 1 },
    { at: impact, opacity: 1, easing: 'ease-out' },
    { at: impact + 0.8, opacity: 0 },
  ]);
  // A streak of light runs over the face while it hangs there.
  play(root.querySelector('.card-sheen'), [
    { at: 0, transform: 'translateX(-130%)' },
    { at: 1.3, transform: 'translateX(-130%)', easing: 'ease-in-out' },
    { at: impact, transform: 'translateX(130%)' },
  ]);
}

/** When the heart beats while the last card is held up. */
const beatsOf = (runout: boolean): number[] => (runout ? [1.1, 1.8, 2.45] : [1, 1.55]);
/** Before this, the last card has risen. After it, everything trembles. */
const RISEN = 0.8;
const STRIKE = 0.15;
/** The picture freezes at the moment of the hit. */
const FREEZE = 0.06;

/** Snatched off the deck, held up huge in the dark, drawn back and smashed down, turning over on the way. */
function smash(stage: Stage): void {
  const { root, deck, hover, impact, runout, layout } = stage;
  const beats = beatsOf(runout);
  const strike = impact - STRIKE;
  const down = { x: 0, y: 0, turned: 0 };
  const throb = (moment: (grow: number) => Omit<Moment, 'at'>): Moment[] => beats.flatMap((beat, i) => [
    { at: beat, ...moment(1 + i * 0.035), easing: 'ease-out' },
    { at: beat + 0.09, ...moment(1.07 + i * 0.035), easing: 'ease-in-out' },
    { at: beat + 0.34, ...moment(1.025 + i * 0.035) },
  ]);
  const swing = (grow: number): string => pose({ ...hover, scale: hover.scale * grow, tilt: -5 + (grow - 1) * 40, lean: 9 });
  const back = { ...hover, x: hover.x + (layout.portrait ? -12 : 34) * layout.unit, y: hover.y - layout.height * 0.035, scale: hover.scale * (runout ? 1.36 : 1.24) };
  const flight: Moment[] = [
    { at: 0, transform: pose(deck), easing: 'cubic-bezier(.3,0,.2,1)' },
    { at: 0.3, transform: pose({ ...hover, x: (deck.x + hover.x) / 2, y: hover.y * 0.7, scale: hover.scale * 0.52, tilt: 17, lean: 22 }), easing: 'cubic-bezier(.2,.6,.2,1)' },
    { at: RISEN, transform: swing(1), easing: 'ease-in-out' },
    ...throb((grow) => ({ transform: swing(grow) })),
    { at: impact - 0.5, transform: swing(1.05 + beats.length * 0.03), easing: 'cubic-bezier(.4,0,.3,1)' },
    { at: strike, transform: pose({ ...back, tilt: -14, lean: 30 }), easing: 'cubic-bezier(.6,0,1,.55)' },
    { at: impact, transform: pose({ ...down, scale: 0.92 }) },
  ];
  land(stage, flight, [
    // It is the only one that stays down while everything around it flies up.
    { at: impact, transform: 'scale(.92)' },
    { at: impact + FREEZE, transform: 'scale(.9)', easing: 'cubic-bezier(.1,.7,.4,1)' },
    { at: impact + 0.16, transform: 'scale(1.05) rotate(1deg)', easing: 'ease-in-out' },
    { at: impact + 0.34, transform: 'scale(1)' },
  ]);
  // Copies of the card that are late by a moment make the blow look faster than the eye. All are gone when it hits.
  root.querySelectorAll('.card-ghost').forEach((ghost, i) => {
    const late = 0.014 * (i + 1);
    play(ghost, [
      { at: 0, opacity: 0, transform: place(back) },
      { at: strike + late, opacity: 0, transform: `${place(back)} rotate(-14deg)` },
      { at: strike + late + 0.01, opacity: 0.34 - i * 0.09, transform: `${place(back)} rotate(-14deg)`, easing: 'cubic-bezier(.6,0,1,.55)' },
      { at: impact - 0.004, opacity: 0.2 - i * 0.05, transform: place({ ...down, scale: 1 + (i + 1) * 0.5 }) },
      { at: impact, opacity: 0, transform: place({ ...down, scale: 1 }) },
    ]);
  });
  const glow = (grow: number): string => place(hover, grow);
  play(root.querySelector('.card-aura'), [
    { at: 0, opacity: 0, transform: place(deck) },
    { at: RISEN, opacity: 0.35, transform: glow(1) },
    ...beats.flatMap((beat, i) => [
      { at: beat, opacity: 0.35, transform: glow(1), easing: 'ease-out' },
      { at: beat + 0.09, opacity: Math.min(1, 0.85 + i * 0.1), transform: glow(1.2 + i * 0.07), easing: 'ease-out' },
      { at: beat + 0.42, opacity: 0.35, transform: glow(1.04) },
    ]),
    { at: impact - 0.4, opacity: 0.4, transform: glow(1.08), easing: 'ease-in' },
    // All light is drawn in before the blow.
    { at: strike, opacity: 0.08, transform: place(back, 0.7) },
    { at: impact, opacity: 0.6, transform: place({ ...down, scale: 1 }, 1.15), easing: 'ease-out' },
    { at: impact + 0.2, opacity: 0, transform: place({ ...down, scale: 1 }, 1) },
  ]);
}

/** The lights go down around the board, and come back when the card has landed. */
function darken({ root, impact, runout }: Stage, river: boolean): void {
  const deep = river ? 0.94 : runout ? 0.8 : 0.66;
  play(root.querySelector('.card-dark'), [
    { at: 0, opacity: 0, easing: 'ease-out' },
    { at: river ? 0.32 : 0.55, opacity: deep * 0.92 },
    { at: impact - 0.05, opacity: river ? 1 : deep },
    { at: impact, opacity: river ? 0.25 : deep * 0.8, easing: 'ease-in-out' },
    { at: impact + (river ? 0.5 : 0.8), opacity: 0 },
  ]);
}

interface Quake {
  /** Pixels of the first jolt. */
  strength: number;
  seconds: number;
  /** How far the camera has moved in when the card strikes. */
  closer: number;
  beats?: number[];
}

/**
 * Moves in while the card is up, a little further with every heartbeat, and then rattles. The first jolt
 * goes down, the way the card went, and is held for a moment before everything lets go.
 */
function shake(element: Element | null, impact: number, { strength, seconds, closer, beats = [] }: Quake): void {
  const rest = { translate: '0px 0px', rotate: '0deg' };
  const steps = Math.round(seconds / 0.034);
  const rattle = Array.from({ length: steps }, (_, i): Moment => {
    const t = i / (steps - 1);
    const force = strength * (1 - t) ** 2.1;
    const way = i % 2 ? 1 : -1;
    return {
      at: impact + FREEZE + 0.02 + t * (seconds - FREEZE - 0.02),
      translate: `${force * 0.7 * Math.sin(i * 2.4 + 0.6)}px ${force * way * 0.9}px`,
      rotate: `${force * 0.034 * Math.sin(i * 1.7 + 0.9)}deg`,
      scale: 1 + closer * 0.8 * (1 - t),
    };
  });
  const jolt = { translate: `${strength * 0.25}px ${strength}px`, rotate: `${strength * 0.03}deg`, scale: 1 + closer * 0.9 };
  play(element, [
    { at: 0, ...rest, scale: 1, easing: 'cubic-bezier(.3,0,.4,1)' },
    ...beats.flatMap((beat, i) => {
      const scale = 1 + closer * (0.3 + 0.16 * i);
      return [
        { at: beat, ...rest, scale, easing: 'ease-out' },
        { at: beat + 0.09, ...rest, scale: scale + closer * (0.16 + 0.05 * i), easing: 'ease-in-out' },
        { at: beat + 0.34, ...rest, scale: scale + closer * 0.05 },
      ];
    }),
    { at: impact - STRIKE, ...rest, scale: 1 + closer, easing: 'ease-in' },
    { at: impact - 0.001, ...rest, scale: 1 + closer * 0.96 },
    { at: impact, ...jolt },
    { at: impact + FREEZE, ...jolt },
    ...rattle,
  ]);
}

/** Cards that lie on the table start to tremble while the last one is held up, more and more. */
function tremble(cards: Iterable<Element>, unit: number, from: number, to: number, strength: number): void {
  const steps = Math.round((to - from) / 0.042);
  for (const card of cards) {
    const phase = Math.random() * 6;
    card.animate(Array.from({ length: steps }, (_, i) => {
      const force = strength * unit * (i / steps) ** 1.7;
      return {
        translate: `${force * Math.sin(i * 2.3 + phase)}px ${force * Math.cos(i * 2.9 + phase)}px`,
        rotate: `${force * 0.4 * Math.sin(i * 1.9 + phase)}deg`,
      };
    }), { delay: ms(from), duration: ms(to - from) });
  }
}

/**
 * The wave gets under everything that lies on the table: each card is lifted by the edge that is hit first,
 * sails for a moment and falls back into its place. The ones close by go first and highest.
 */
function lift(cards: Iterable<Element>, wave: Wave, unit: number, start: number, power: number): Flight[] {
  return [...cards].flatMap((card, i): Flight[] => {
    const spot = card.parentElement;
    if (!spot) return [];
    const box = card.getBoundingClientRect();
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const { a, b } = new DOMMatrix(getComputedStyle(spot).transform);
    const turn = (Math.atan2(b, a) * 180) / Math.PI;
    const width = (card as HTMLElement).offsetWidth * Math.hypot(a, b);
    const height = power * unit * Math.max(0.42, 1 - wave.distance(at) / (1250 * unit));
    // What is thrown higher stays up longer. No two of them come down at quite the same time.
    const flight = { at, width, turn, height, starts: wave.arrival(at), seconds: 0.3 + Math.sqrt(height / unit) * 0.066 + (i % 3) * 0.028 };

    const [x, y] = [at.x - wave.at.x, at.y - wave.at.y];
    const far = Math.hypot(x, y) || 1;
    const way = { x: x / far, y: y / far };
    // The axis lies across the wind, seen from a card that may lie at an angle itself.
    const askew = (turn * Math.PI) / 180;
    const axis = { x: -way.y * Math.cos(askew) + way.x * Math.sin(askew), y: way.y * Math.sin(askew) + way.x * Math.cos(askew) };
    const lean = Math.min(58, 15 + (height / width) * 62);
    const roll = (i % 2 ? -1 : 1) * Math.min(9, 2 + (height / width) * 9);
    const timing = { delay: ms(start + flight.starts), duration: ms(flight.seconds) };
    const frames = Array.from({ length: 33 }, (_, step) => flightAt(step / 32));
    spot.animate(frames.map(({ up, out }) => ({
      translate: `${way.x * out * height * 0.2}px ${way.y * out * height * 0.14 - up * height}px`,
    })), timing);
    card.animate(frames.map((now) => ({
      transform: `scale(${1 + now.up * Math.min(0.2, (height / width) * 0.17)}) rotate3d(${axis.x}, ${axis.y}, 0, ${now.lean * lean}deg) rotate(${now.out * roll}deg)`,
    })), timing);
    return [flight];
  });
}

/** The rest of the cards and the dealer button are heavier. They only jump a little. */
function jump(things: Iterable<Element>, wave: Wave, unit: number, start: number, power: number): void {
  for (const thing of things) {
    const box = thing.getBoundingClientRect();
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const tilt = power * 0.32 * Math.sign(at.x - wave.at.x);
    thing.animate(Array.from({ length: 21 }, (_, step) => {
      const { up, lean } = flightAt(step / 20);
      return { translate: `0px ${-up * power * unit}px`, rotate: `${lean * tilt}deg` };
    }), { delay: ms(start + wave.arrival(at)), duration: 260 + 60 * Math.sqrt(power) });
  }
}

/** Everyone at the table leans back in the wind and swings upright again. */
function sway(players: Iterable<HTMLElement>, wave: Wave, unit: number, start: number, power: number): void {
  for (const player of players) {
    const at = { x: player.offsetLeft, y: player.offsetTop };
    const [x, y] = [at.x - wave.at.x, at.y - wave.at.y];
    const far = Math.hypot(x, y) || 1;
    const push = power * unit * Math.max(0.45, 1 - wave.distance(at) / (1700 * unit));
    player.animate(Array.from({ length: 31 }, (_, step) => {
      const t = step / 30;
      const force = push * Math.sin((t ** 0.62) * Math.PI * 3) * Math.exp(-3.1 * t) * 1.75 * (1 - t);
      return { translate: `${(x / far) * force}px ${(y / far) * force}px`, rotate: `${Math.sign(x) * force * 0.2}deg` };
    }), { delay: ms(start + wave.arrival(at)), duration: 1150 });
  }
}

/** The lamps on the walls go out, flare up and find their way back. */
function flicker(room: Element | null, impact: number, runout: boolean): void {
  const { filter } = room ? getComputedStyle(room) : { filter: 'none' };
  const lit = (brightness: number, saturation = 1): string => `brightness(${brightness}) saturate(${saturation}) hue-rotate(0deg)`;
  room?.animate([
    { offset: 0, filter: lit(1.7, 1.2) },
    { offset: 0.07, filter: lit(0.12) },
    { offset: 0.16, filter: lit(1.1) },
    { offset: 0.23, filter: lit(0.2) },
    { offset: 0.36, filter: lit(0.75) },
    { offset: 0.44, filter: lit(0.28) },
    { offset: 0.7, filter: lit(0.62, 0.9) },
    { filter },
  ], { delay: ms(impact), duration: runout ? 1500 : 1000, easing: 'linear' });
}

/** The buttons around the table step back during the show, and shake along. */
function stepBack(controls: Iterable<Element>, impact: number, strength: number, dim: number, seconds: number): void {
  for (const control of controls) {
    play(control, [
      { at: 0, opacity: 1 },
      { at: 0.5, opacity: dim },
      { at: impact, opacity: dim },
      { at: impact + 0.6, opacity: 1 },
    ]);
    shake(control, impact, { strength, seconds, closer: 0 });
  }
}

export interface Actors {
  scene: HTMLElement;
  chips: ChipTable | null;
  blast: Blast | null;
}

/** Plays the way of one card onto the table, from the deck until the last bit of dust has settled. */
export function perform(drama: Drama, suit: Suit, { scene, chips, blast }: Actors, layout: Layout, runout: boolean): void {
  const river = drama === 'river';
  const slot = layout.board[river ? 4 : 3];
  const root = scene.querySelector(`.table-card[data-drama='${drama}']`);
  const card = root?.querySelector('.card-throw');
  if (!slot || !root || !card) return;
  const { unit, deck } = layout;
  const impact = impactOf(drama, runout);
  const stage: Stage = {
    root, card, layout, slot, impact, runout,
    hover: river ? hoverAt(layout, slot, 0.47, 3.6) : hoverAt(layout, slot, 0.37, 2.7),
    deck: { x: deck.x - slot.x, y: deck.y - slot.y, scale: deck.width / slot.width, turned: 180 },
  };
  const others = [...scene.querySelectorAll('.table-card > .card-throw')].filter((other) => other !== card);
  const players = scene.querySelectorAll<HTMLElement>('.tag-place:not([data-bottom])');
  const controls = scene.parentElement?.querySelectorAll('.bar, .corner, .controls') ?? [];
  const force = river ? (runout ? 1.5 : 1) : runout ? 1.25 : 1;

  darken(stage, river);
  // On narrow screens, names and chips usually lie above the cards. Not now.
  play(scene.querySelector('.cards-layer'), [{ at: 0, zIndex: 1 }, { at: impact + 0.2, zIndex: 1 }]);
  const held = { x: slot.x + stage.hover.x, y: slot.y + stage.hover.y, width: slot.width * stage.hover.scale };
  const wave = river ? new Wave(slot, 1500 * unit * Math.sqrt(force), 1.25) : new Wave(slot, 1300 * unit, 0.9);
  const waits = river ? FREEZE : 0;
  const flights = lift(others, wave, unit, impact + waits, river ? (runout ? 82 : 54) : runout ? 15 : 10);
  blast?.start({ drama, suit, impact, force, slot, held, wave, waits, flights }, layout);

  if (!river) {
    spin(stage);
    chips?.jolt(wave, { impact, height: runout ? 0.6 : 0.38 });
    shake(scene.querySelector('.table-zoom'), impact, { strength: (runout ? 10 : 6) * unit, seconds: 0.42, closer: 0.035 });
    shake(scene.querySelector('.room'), impact, { strength: 3 * unit, seconds: 0.42, closer: 0.02 });
    stepBack(controls, impact, 2 * unit, 0.55, 0.4);
    return;
  }

  smash(stage);
  const strength = (runout ? 30 : 19) * unit;
  const seconds = runout ? 1.5 : 1;
  const beats = beatsOf(runout);
  tremble(others, unit, RISEN, impact - 0.02, runout ? 3.6 : 2.4);
  chips?.jolt(wave, { impact: impact + waits, height: runout ? 3.4 : 2.1, trembles: RISEN });
  jump(scene.querySelectorAll('.deck > div:last-child, .dealer-button'), wave, unit, impact + waits, runout ? 26 : 16);
  sway(players, wave, unit, impact + waits, runout ? 46 : 30);
  shake(scene.querySelector('.table-zoom'), impact, { strength, seconds, closer: runout ? 0.13 : 0.085, beats });
  // The picture of the room is only slightly larger than the window, so it moves less than it grows.
  shake(scene.querySelector('.room'), impact, { strength: strength * 0.5, seconds: seconds * 1.15, closer: runout ? 0.09 : 0.07, beats });
  flicker(scene.querySelector('.room'), impact, runout);
  stepBack(controls, impact, strength * 0.45, 0.16, seconds);

  // Black bars close in like in a film.
  for (const [bar, away] of [['::before', '-101%'], ['::after', '101%']] as const) {
    play(scene.querySelector('.letterbox'), [
      { at: 0, transform: `translateY(${away})`, easing: 'cubic-bezier(.3,0,.2,1)' },
      { at: 0.6, transform: 'translateY(0)' },
      { at: impact + 0.7, transform: 'translateY(0)', easing: 'cubic-bezier(.6,0,.2,1)' },
      { at: impact + 1.5, transform: `translateY(${runout ? '0' : away})` },
    ], { pseudoElement: bar });
  }
  const flash = scene.querySelector<HTMLElement>('.impact-flash');
  flash?.style.setProperty('--at', `${slot.x}px ${slot.y}px`);
  flash?.animate([
    { opacity: 1 }, { offset: 0.16, opacity: 0.9, easing: 'cubic-bezier(.1,.6,.4,1)' }, { opacity: 0 },
  ], { delay: ms(impact), duration: runout ? 380 : 280 });
  if (runout) {
    // Lightning answers from outside.
    scene.querySelector('.flash')?.animate(
      [{ opacity: 0, offset: 0 }, { opacity: 0.34, offset: 0.06 }, { opacity: 0.06, offset: 0.2 }, { opacity: 0.24, offset: 0.3 }, { opacity: 0 }],
      { delay: ms(impact + 0.95), duration: 900, easing: 'ease-out' },
    );
  }
}
