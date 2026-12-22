import { useSyncExternalStore } from 'react';

export interface Settings {
  /** From 0 to 1. */
  effects: number;
  music: number;
  muted: boolean;
  /** Four colours make hearts and diamonds, and clubs and spades, easier to tell apart. */
  deck: 'two' | 'four';
  /** Calm turns off swaying, flashes and camera moves. */
  motion: 'full' | 'calm';
}

const KEY = 'poker-settings';

const defaults = (): Settings => ({
  effects: 0.8,
  music: 0.55,
  muted: false,
  deck: 'two',
  motion: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'calm' : 'full',
});

function load(): Settings {
  try {
    return { ...defaults(), ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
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
