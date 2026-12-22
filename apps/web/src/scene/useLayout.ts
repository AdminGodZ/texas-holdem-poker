import { useEffect, useMemo, useState } from 'react';
import { createLayout, type Layout } from './layout.ts';

export function useLayout(): Layout {
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const update = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return useMemo(() => createLayout(size.width, size.height), [size]);
}
