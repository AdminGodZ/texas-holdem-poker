import { useSyncExternalStore } from 'react';

const subscribe = (notify: () => void): (() => void) => {
  window.addEventListener('popstate', notify);
  return () => window.removeEventListener('popstate', notify);
};

export function navigate(path: string): void {
  if (path === window.location.pathname) return;
  window.history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export const tablePath = (id: string): string => `/table/${id}`;

/** The table in the address bar, or null on the home screen. */
export function useTableId(): string | null {
  const path = useSyncExternalStore(subscribe, () => window.location.pathname);
  return /^\/table\/([a-z0-9]{6})\/?$/i.exec(path)?.[1]?.toLowerCase() ?? null;
}

/** Accepts a code or an invite link, also one that was copied along with the message around it. */
export const readTableCode = (text: string): string | null =>
  (/\/table\/([a-z0-9]{6})(?![a-z0-9])/i.exec(text) ?? /^\s*([a-z0-9]{6})\s*$/i.exec(text))?.[1]?.toLowerCase() ?? null;
