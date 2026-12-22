import { BOT_LEVELS, type BotLevel } from '@poker/engine';
import type { CreateTable } from '@poker/protocol';
import { SEAT_COUNT, SMALL_BLINDS, STARTING_CHIPS, TURN_SECONDS } from '@poker/protocol/options';
import { useState } from 'react';
import { ask } from '../lib/connection.ts';
import { navigate, tablePath } from '../lib/route.ts';
import { chips } from '../lib/story.ts';
import { Button, Choice, messageOf, Problem } from './bits.tsx';

type Skill = BotLevel | 'mixed';

export const LEVEL_NAMES: Record<Skill, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', mixed: 'Mixed' };

const MIX: BotLevel[] = ['medium', 'easy', 'hard', 'medium', 'easy', 'hard', 'medium'];
const SKILLS = [...BOT_LEVELS, 'mixed'] as const;

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ value: from + i, label: String(from + i) }));

/** Choices for a new table. With bots only it starts right away, with friends it opens a lobby first. */
export function TableSetup({ friends, onBack }: { friends: boolean; onBack: () => void }) {
  const [count, setCount] = useState(friends ? 0 : 4);
  const [skill, setSkill] = useState<Skill>('mixed');
  const [startingChips, setStartingChips] = useState<CreateTable['startingChips']>(1000);
  const [smallBlind, setSmallBlind] = useState<CreateTable['smallBlind']>(5);
  const [turnSeconds, setTurnSeconds] = useState<CreateTable['turnSeconds']>(30);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const open = async () => {
    setBusy(true);
    setProblem(null);
    const bots = Array.from({ length: count }, (_, i) => (skill === 'mixed' ? (MIX[i]!) : skill));
    try {
      const { tableId } = await ask<{ tableId: string }>((socket, ack) =>
        socket.emit('table:create', { bots, startingChips, smallBlind, turnSeconds, startNow: !friends }, ack),
      );
      navigate(tablePath(tableId));
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <h2>{friends ? 'Play with friends' : 'Play with bots'}</h2>
      {friends && <p className="panel-intro">You get a link to share. Bots can fill the seats that stay empty.</p>}
      <Choice label={friends ? 'Bots at the table' : 'Opponents'} options={range(friends ? 0 : 1, SEAT_COUNT - 1)} value={count} onChange={setCount} />
      {count > 0 && (
        <Choice label="Bot difficulty" options={SKILLS.map((value) => ({ value, label: LEVEL_NAMES[value] }))} value={skill} onChange={setSkill} />
      )}
      <Choice label="Starting chips" options={STARTING_CHIPS.map((value) => ({ value, label: chips(value) }))} value={startingChips} onChange={setStartingChips} />
      <Choice label="Blinds" options={SMALL_BLINDS.map((value) => ({ value, label: `${value} / ${value * 2}` }))} value={smallBlind} onChange={setSmallBlind} />
      <Choice label="Turn timer" options={TURN_SECONDS.map((value) => ({ value, label: `${value} s` }))} value={turnSeconds} onChange={setTurnSeconds} />
      <Problem>{problem}</Problem>
      <div className="panel-actions">
        <Button look="ember" disabled={busy} onClick={() => void open()}>{friends ? 'Open the table' : 'Deal me in'}</Button>
        <Button look="quiet" onClick={onBack}>Back</Button>
      </div>
    </div>
  );
}
