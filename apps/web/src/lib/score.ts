import type { TableView } from '@poker/protocol';
import type { SceneSound } from '../scene/Scene.tsx';
import { audio, type SoundName } from './audio.ts';
import type { StoryEvent } from './story.ts';

const SCENE_SOUNDS: Record<Parameters<SceneSound>[0], SoundName> = {
  deal: 'card-deal', flip: 'card-flip', fold: 'card-fold', bet: 'chips-bet', raise: 'chips-raise', allIn: 'chips-all-in',
  collect: 'chips-collect', win: 'chips-win', thunder: 'thunder',
};

/** Sounds of things that move in the picture. */
export const sceneSound: SceneSound = (kind, delay) => audio.play(SCENE_SOUNDS[kind], delay);

/** Sounds of what happens in the game. */
export function playEvents(events: readonly StoryEvent[], view: TableView): void {
  for (const event of events) {
    switch (event.kind) {
      case 'hand':
        if (event.number === 1) audio.play('shuffle', 0, 1, 1);
        break;
      case 'action': {
        const label = event.seat.hand?.lastAction?.label;
        if (label === 'check') audio.play('check');
        if (label === 'all in') {
          audio.stop('all-in');
          audio.play('all-in');
        }
        break;
      }
      case 'myTurn':
        audio.play('your-turn', 0.1, 1, 1);
        break;
      case 'riverSoon':
        audio.play('river-tension', 0.2);
        break;
      case 'result': {
        audio.stop('river-tension');
        const shown = event.result.shown.length > 0;
        const wait = shown ? 1.1 : 0.4;
        if (event.myPayout > 0) audio.play(event.myPayout >= view.settings.smallBlind * 40 ? 'win-big' : 'win-small', wait);
        else if (event.iPlayed) audio.play('lose', wait);
        audio.play('shuffle', shown ? 4.4 : 0.9, 0.7);
        break;
      }
      default:
    }
  }
}
