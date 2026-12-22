import type { Reaction } from '@poker/protocol';
import { useSettings } from '../lib/settings.ts';
import { de } from './de.ts';
import { en } from './en.ts';
import { germanError } from './errors.ts';

export const texts = {
  en: { ...en, lang: 'en', error: (message: string) => message },
  de: { ...de, lang: 'de', error: germanError },
} as const;

export type Text = (typeof texts)[keyof typeof texts];

export const useText = (): Text => texts[useSettings().language];

export function reactionText(reaction: Reaction, t: Text): string {
  return reaction === 'Nice hand' || reaction === 'Bluff?' || reaction === 'So close' ? t.reactions[reaction] : reaction;
}
