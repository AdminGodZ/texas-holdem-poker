import { BOT_LEVELS, type BotLevel } from '@poker/engine';
import type { CreateTable } from '@poker/protocol';
import { SEAT_COUNT, SMALL_BLINDS, STARTING_CHIPS, TURN_SECONDS } from '@poker/protocol/options';
import { useState } from 'react';
import { useText } from '../i18n/index.ts';
import { ask } from '../lib/connection.ts';
import { navigate, tablePath } from '../lib/route.ts';
import { Button, Choice, messageOf, Problem } from './bits.tsx';

type Skill = BotLevel | 'mixed';

const MIX: BotLevel[] = ['medium', 'easy', 'hard', 'medium', 'easy', 'hard', 'medium'];
const SKILLS = [...BOT_LEVELS, 'mixed'] as const;

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ value: from + i, label: String(from + i) }));

/** Choices for a new table. With bots only it starts right away, with friends it opens a lobby first. */
export function TableSetup({ friends, onBack }: { friends: boolean; onBack: () => void }) {
  const t = useText();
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
      <h2>{friends ? t.friends : t.bots}</h2>
      {friends && <p className="panel-intro">{t.friendsHint}</p>}
      <Choice label={friends ? t.botsAtTable : t.opponents} options={range(friends ? 0 : 1, SEAT_COUNT - 1)} value={count} onChange={setCount} />
      {count > 0 && (
        <Choice label={t.difficulty} options={SKILLS.map((value) => ({ value, label: t.levels[value] }))} value={skill} onChange={setSkill} />
      )}
      <Choice label={t.starting} options={STARTING_CHIPS.map((value) => ({ value, label: t.chips(value) }))} value={startingChips} onChange={setStartingChips} />
      <Choice label={t.blinds} options={SMALL_BLINDS.map((value) => ({ value, label: `${value} / ${value * 2}` }))} value={smallBlind} onChange={setSmallBlind} />
      <Choice label={t.timer} options={TURN_SECONDS.map((value) => ({ value, label: `${value} s` }))} value={turnSeconds} onChange={setTurnSeconds} />
      <Problem>{problem}</Problem>
      <div className="panel-actions">
        <Button look="ember" disabled={busy} onClick={() => void open()}>{friends ? t.open : t.start}</Button>
        <Button look="quiet" onClick={onBack}>{t.back}</Button>
      </div>
    </div>
  );
}
