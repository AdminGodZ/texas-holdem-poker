import type { Account } from '@poker/protocol';
import type { Item, Kind } from '@poker/protocol/collection';
import { useRef, useState } from 'react';
import { pick } from '../lib/api.ts';
import { messageOf } from './bits.tsx';

/** Puts things on. What was just picked shows at once, and if the server says no, it goes back. */
export function useWear<K extends Kind>(kind: K, account: Account | null | undefined, onAccount: (account: Account) => void) {
  const [trying, setTrying] = useState<Item<K> | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const latest = useRef(0);
  const wear = async (item: Item<K>) => {
    const turn = ++latest.current;
    setTrying(item);
    setProblem(null);
    try {
      const next = await pick('wear', kind, item);
      if (turn === latest.current) onAccount(next);
    } catch (error) {
      if (turn === latest.current) setProblem(messageOf(error));
    } finally {
      if (turn === latest.current) setTrying(null);
    }
  };
  return { worn: trying ?? (account?.look[kind] as Item<K> | undefined), wear, problem, setProblem };
}
