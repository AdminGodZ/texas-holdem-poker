import { useCallback, useRef, useState } from 'react';

/** A message that goes away by itself. A newer one always gets its full time. */
export function useNotice(ms: number): [notice: string | null, show: (message: string) => void] {
  const [notice, setNotice] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((message: string) => {
    setNotice(message);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(null), ms);
  }, [ms]);
  return [notice, show];
}
