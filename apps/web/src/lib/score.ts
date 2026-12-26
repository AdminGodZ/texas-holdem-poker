import type { TableView } from '@poker/protocol';
import { PACE, RUNOUT } from '@poker/protocol/pace';
import { sideOf } from '../scene/layout.ts';
import type { SceneSound } from '../scene/Scene.tsx';
import { audio, type SoundName } from './audio.ts';
import type { StoryEvent } from './story.ts';

const SCENE_SOUNDS: Record<Parameters<SceneSound>[0], SoundName> = {
  deal: 'card-deal', flip: 'card-flip', fold: 'card-fold', gather: 'card-gather',
  turnLift: 'turn-lift', turnLand: 'turn-land',
  lift: 'river-lift', liftLong: 'river-lift-long', slam: 'card-slam', boom: 'river-boom', quake: 'river-quake',
  bet: 'chips-bet', raise: 'chips-raise', allIn: 'chips-all-in',
  collect: 'chips-collect', win: 'chips-win', thunder: 'thunder', gatherLight: 'turn-lift', arrive: 'turn-land',
};

/** How far sounds move to the side. The table is in front of you, not around you. */
const WIDTH = 0.35;

/** These take up the whole room, so they stay in the middle. */
const CENTRED = new Set<Parameters<SceneSound>[0]>(['turnLift', 'turnLand', 'lift', 'liftLong', 'slam', 'boom', 'quake', 'thunder', 'gatherLight', 'arrive']);

/** Seconds into the recording of the tension at which the last card leaves the deck. */
const TENSION_LIFTS = 3;

/** Sounds of things that move in the picture. */
export const sceneSound: SceneSound = (kind, delay, from = 0.5) => {
  if (kind === 'slam') {
    // Whatever led up to the last card falls silent just before it lands.
    audio.stop('river-tension', 0.25, delay - 0.3);
    audio.duck(delay, 0.04, 1.6);
  } else if (kind === 'turnLand') audio.duck(delay, 0.35, 0.8);
  audio.play(SCENE_SOUNDS[kind], { delay, pan: CENTRED.has(kind) ? 0 : (from * 2 - 1) * WIDTH });
};

/** Sounds of what happens in the game. */
export function playEvents(events: readonly StoryEvent[], view: TableView): void {
  /** Chips that were just bet come to rest about half a second after the move, a knock is over sooner. */
  let settled = 0.25;
  for (const event of events) {
    switch (event.kind) {
      case 'hand':
        if (event.number === 1) audio.play('shuffle', { patience: 1 });
        break;
      case 'action': {
        const label = event.seat.hand?.lastAction?.label;
        if (label === 'check') audio.play('check', { pan: sideOf(event.seat.seat, view.you.seat) * WIDTH });
        else if (label !== 'fold') settled = 0.76;
        if (label === 'all in') {
          audio.stop('all-in');
          audio.play('all-in');
        }
        break;
      }
      case 'myTurn':
        audio.play('your-turn', { delay: settled, patience: 1 });
        break;
      case 'riverSoon':
        // The fourth card has just left the deck. As it lands, the tension swells up and carries over into the last one.
        audio.play('river-tension', { delay: PACE.turn, skip: TENSION_LIFTS - (RUNOUT.turn - PACE.turn) });
        break;
      case 'result': {
        audio.stop('river-tension');
        const wait = event.result.shown.length > 0 ? PACE.callWinner : 0.4;
        if (event.myPayout > 0) audio.play(event.myPayout >= view.blinds.small * 40 ? 'win-big' : 'win-small', { delay: wait });
        else if (event.iPlayed) audio.play('lose', { delay: wait });
        break;
      }
      default:
    }
  }
}
