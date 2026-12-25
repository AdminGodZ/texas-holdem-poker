import { useCallback, useRef, useState } from 'react';

/** A message that goes away by itself. A newer one always gets its full time. */
export function useNotice<T = string>(ms: number): [notice: T | null, show: (message: T) => void] {
  const [notice, setNotice] = useState<T | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((message: T) => {
    setNotice(() => message);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(null), ms);
  }, [ms]);
  return [notice, show];
}
