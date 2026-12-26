import type { BotLevel } from '@poker/engine';
import type { CreateTable, Venue } from '@poker/protocol';
import type { Mask } from '@poker/protocol/collection';
import { useSyncExternalStore } from 'react';

export type Language = 'en' | 'de';

/** The choices for a new table. */
export interface TableChoice extends Pick<CreateTable, 'startingChips' | 'smallBlind' | 'turnSeconds' | 'rising'> {
  opponents: number;
  skill: BotLevel | 'mixed';
}

export interface Settings {
  language: Language;
  /** From 0 to 1. */
  effects: number;
  music: number;
  muted: boolean;
  /** Four colours make hearts and diamonds, and clubs and spades, easier to tell apart. */
  deck: 'two' | 'four';
  /** Calm turns off swaying, flashes and camera moves. */
  motion: 'full' | 'calm';
  /** What the last table was opened with. */
  table?: Partial<TableChoice>;
  /** The scene picked last. The next new table stands there. */
  venue?: Venue;
  /** The face on the start page: the one you play with, or the one you picked before you had an account. */
  face?: Mask;
}

const KEY = 'poker-settings';

const defaults = (): Settings => ({
  language: /^de(?:-|$)/i.test(navigator.language) ? 'de' : 'en',
  effects: 0.8,
  music: 0.15,
  muted: false,
  deck: 'two',
  motion: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'calm' : 'full',
});

function load(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    // Older clients saved every slider when any setting changed, including the old 55% default.
    if (saved.language === undefined && saved.music === 0.55) delete saved.music;
    if (saved.language !== 'de' && saved.language !== 'en') delete saved.language;
    return { ...defaults(), ...saved };
  } catch {
    return defaults();
  }
}

let current = load();
const listeners = new Set<() => void>();

export const getSettings = (): Settings => current;

export function updateSettings(change: Partial<Settings>): void {
  current = { ...current, ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Private windows may refuse storage. The settings then last until the page is closed.
  }
  for (const notify of listeners) notify();
}

export function onSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useSettings = (): Settings => useSyncExternalStore(onSettings, getSettings);
