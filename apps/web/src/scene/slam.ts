import type { Layout, Point } from './layout.ts';
import { riverImpact } from './rhythm.ts';

const MOTES = 18;
export const motes = Array.from({ length: MOTES }, (_, i) => i);

const ms = (seconds: number): number => seconds * 1000;

/** The card is snatched off the deck, held up towards the camera and smashed down, turning over on the way. */
function throwCard(river: Element, card: Element, { deck, unit }: Layout, { x: left, y: top, width }: Point & { width: number }, impact: number, runout: boolean): void {
  const total = impact + 0.26;
  const strike = impact - (runout ? 0.15 : 0.13);
  const lifted = runout ? 0.72 : 0.55;
  const pose = (x: number, y: number, tilt: number, lean: number, turned: number, scale: number) =>
    `translate(${x}px, ${y}px) scale(${scale}) rotate(${tilt}deg) rotateX(${lean}deg) rotateY(${turned}deg)`;
  const high = -78 * unit;
  // Fading the turning part itself would flatten it, and the face would show through the back.
  river.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 60 });
  card.animate([
    { offset: 0, transform: pose(deck.x - left, deck.y - top, 0, 0, 180, deck.width / width), easing: 'cubic-bezier(.2,.75,.3,1)' },
    { offset: lifted / total, transform: pose(0, high * 0.8, -5, 16, 180, 1.85), easing: 'cubic-bezier(.4,0,.6,1)' },
    { offset: strike / total, transform: pose(0, high * 1.25, -11, 24, 180, runout ? 2.3 : 2.05), easing: 'cubic-bezier(.55,0,1,.55)' },
    { offset: impact / total, transform: pose(0, 0, 0, 0, 0, 1), easing: 'ease-out' },
    { offset: (impact + 0.045) / total, transform: pose(0, 0, 0.8, 0, 0, 0.94), easing: 'ease-out' },
    { offset: (impact + 0.14) / total, transform: pose(0, 0, -0.4, 0, 0, 1.02), easing: 'ease-in-out' },
    { offset: 1, transform: pose(0, 0, 0, 0, 0, 1) },
  ], { duration: ms(total) });
  river.querySelector('.card-shade')?.animate([
    { offset: 0, opacity: 0, transform: 'scale(1.9)' },
    { offset: lifted / impact, opacity: 0.42, transform: 'scale(1.9)' },
    { offset: strike / impact, opacity: 0.36, transform: 'scale(2.1)', easing: 'cubic-bezier(.55,0,1,.55)' },
    { offset: 1, opacity: 0.9, transform: 'scale(1)' },
  ], { duration: ms(impact) });
}

/** Moves in while the card is up, then rattles. The first jolt goes down, the way the card went. */
function shake(element: Element | null, impact: number, seconds: number, strength: number, closer: number): void {
  const total = impact + seconds;
  const steps = Math.round(seconds / 0.036);
  const rattle = Array.from({ length: steps }, (_, i) => {
    const t = i / (steps - 1);
    const force = strength * (1 - t) ** 2;
    const way = i % 2 ? -1 : 1;
    return {
      offset: Math.min(1, (impact + 0.014 + t * (seconds - 0.014)) / total),
      translate: `${force * 0.62 * Math.sin(i * 2.4)}px ${force * way}px`,
      rotate: `${force * 0.028 * Math.sin(i * 1.7 + 0.9)}deg`,
      scale: 1 + closer * (1 - t),
    };
  });
  const rest = { translate: '0px 0px', rotate: '0deg' };
  element?.animate([
    { offset: 0, ...rest, scale: 1, easing: 'cubic-bezier(.3,0,.4,1)' },
    { offset: impact / total, ...rest, scale: 1 + closer },
    ...rattle,
  ], { duration: ms(total) });
}

/** Everything else on the table leaves the felt for a moment, first what lies closest. */
function hop(cards: Iterable<Element>, unit: number, slot: Point, impact: number, runout: boolean): void {
  let n = 0;
  for (const card of cards) {
    const box = card.getBoundingClientRect();
    const distance = Math.hypot(box.x + box.width / 2 - slot.x, box.y + box.height / 2 - slot.y) / unit;
    const height = (runout ? 17 : 11) * unit * Math.max(0.3, 1 - distance / 700);
    const tilt = (n++ % 2 ? -1 : 1) * height * 0.16;
    card.animate([
      { translate: '0px 0px', rotate: '0deg', easing: 'cubic-bezier(.1,.6,.4,1)' },
      { offset: 0.3, translate: `0px ${-height}px`, rotate: `${tilt}deg`, easing: 'cubic-bezier(.6,0,.9,.4)' },
      { offset: 0.62, translate: '0px 0px', rotate: `${tilt * 0.2}deg`, easing: 'cubic-bezier(.1,.6,.4,1)' },
      { offset: 0.8, translate: `0px ${-height * 0.22}px`, rotate: `${tilt * -0.15}deg`, easing: 'cubic-bezier(.6,0,.9,.4)' },
      { translate: '0px 0px', rotate: '0deg' },
    ], { delay: ms(impact + distance / 9000), duration: 360 });
  }
}

/** A ring of light runs across the felt and dust flies out from under the card. */
function burst(element: HTMLElement | null, { unit, board }: Layout, impact: number, runout: boolean): void {
  if (!element) return;
  const delay = ms(impact);
  const size = runout ? 1.35 : 1;
  element.querySelector('.impact-glow')?.animate(
    [{ opacity: runout ? 1 : 0.8, transform: 'scale(.5)' }, { opacity: 0, transform: `scale(${1.5 * size})` }],
    { delay, duration: 420, easing: 'cubic-bezier(.1,.7,.3,1)' },
  );
  element.querySelector('.impact-ring')?.animate(
    [{ opacity: 0.75, transform: 'scale(.3)' }, { opacity: 0, transform: `scale(${1.25 * size})` }],
    { delay, duration: 520, easing: 'cubic-bezier(.1,.6,.3,1)' },
  );
  const width = board[4]!.width;
  element.querySelectorAll('.impact-mote').forEach((mote, i) => {
    const angle = ((i + Math.random() * 0.8) / MOTES) * Math.PI * 2;
    const reach = (0.75 + Math.random() * 1.05) * width * size;
    const at = (out: number, lift: number, scale: number) =>
      `translate(${Math.cos(angle) * out}px, ${Math.sin(angle) * out * 0.72 - lift}px) scale(${scale})`;
    mote.animate([
      { opacity: 0.9, transform: at(width * 0.45, 0, 1), easing: 'cubic-bezier(.1,.7,.4,1)' },
      { offset: 0.45, opacity: 0.6, transform: at(width * 0.45 + reach * 0.8, (10 + Math.random() * 26) * unit, 0.8), easing: 'ease-in' },
      { opacity: 0, transform: at(width * 0.45 + reach, 0, 0.3) },
    ], { delay, duration: 480 + Math.random() * 420 });
  });
}

/**
 * The last board card is smashed onto the table and everything shakes. All movements start in the
 * same frame and share one clock, so picture and sound meet at the moment of impact.
 */
export function slam(scene: HTMLElement, layout: Layout, runout: boolean): void {
  const slot = layout.board[4];
  const river = scene.querySelector('.table-card[data-river]');
  const thrown = river?.querySelector('.card-throw');
  if (!slot || !river || !thrown) return;
  const impact = riverImpact(runout);
  const { unit } = layout;
  throwCard(river, thrown, layout, slot, impact, runout);
  hop(scene.querySelectorAll('.table-card:not([data-river]) > .card-throw'), unit, slot, impact, runout);
  burst(scene.querySelector('.impact'), layout, impact, runout);

  const seconds = runout ? 0.72 : 0.5;
  const strength = (runout ? 17 : 10) * unit;
  shake(scene.querySelector('.table-zoom'), impact, seconds, strength, runout ? 0.05 : 0.022);
  // The picture of the room is only slightly larger than the window, so it moves less than it grows.
  shake(scene.querySelector('.room'), impact, seconds, strength * 0.5, 0.03);
  scene.querySelector('.hush')?.animate(
    [{ opacity: 0, easing: 'ease-out' }, { opacity: runout ? 0.85 : 0.5, offset: impact / (impact + 0.3) }, { opacity: 0 }],
    { duration: ms(impact + 0.3) },
  );
  if (runout) {
    scene.querySelector('.flash')?.animate(
      [{ opacity: 0.6 }, { opacity: 0.1, offset: 0.14 }, { opacity: 0.4, offset: 0.24 }, { opacity: 0 }],
      { delay: ms(impact), duration: 700, easing: 'ease-out' },
    );
  }
}
