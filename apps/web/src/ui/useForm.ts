import { type SubmitEvent, useState } from 'react';
import { audio } from '../lib/audio.ts';
import { messageOf } from './bits.tsx';

/** Reads a form, shows that it is being sent, and keeps the error if it fails. */
export function useForm(send: (values: Partial<Record<string, string>>) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [key, typeof value === 'string' ? value : '']));
    setBusy(true);
    setProblem(null);
    send(values)
      .catch((error: unknown) => {
        audio.play('ui-error');
        setProblem(messageOf(error));
      })
      .finally(() => setBusy(false));
  };
  return { busy, problem, submit };
}
