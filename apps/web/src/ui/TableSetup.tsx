import { BOT_LEVELS, type BotLevel } from '@poker/engine';
import type { CreateTable } from '@poker/protocol';
import { BOT_NAMES, type BotName, BOTS, nextBot } from '@poker/protocol/collection';
import { SEAT_COUNT, SMALL_BLINDS, STARTING_CHIPS, TURN_SECONDS, VENUES } from '@poker/protocol/options';
import { useEffect, useId, useRef, useState } from 'react';
import { useText } from '../i18n/index.ts';
import { audio } from '../lib/audio.ts';
import { ask } from '../lib/connection.ts';
import { navigate, tablePath } from '../lib/route.ts';
import { getSettings, type TableChoice, updateSettings } from '../lib/settings.ts';
import { maskPicture } from '../scene/wardrobe.ts';
import { Button, Choice, Dialog, messageOf, Problem, RisingBlinds, TurnTimer } from './bits.tsx';

const MIX: BotLevel[] = ['medium', 'easy', 'hard', 'medium', 'easy', 'hard', 'medium'];
const SKILLS = [...BOT_LEVELS, 'mixed'] as const;

/** What was picked last time, as long as it is still on offer. */
function lastChoice(): TableChoice {
  const { table } = getSettings();
  const from = <T,>(options: readonly T[], value: T | undefined, fallback: T): T => (value !== undefined && options.includes(value) ? value : fallback);
  return {
    opponents: from([1, 2, 3, 4, 5, 6, 7], table?.opponents, 4),
    skill: from(SKILLS, table?.skill, 'mixed'),
    startingChips: from(STARTING_CHIPS, table?.startingChips, 1000),
    smallBlind: from(SMALL_BLINDS, table?.smallBlind, 5),
    turnSeconds: from(TURN_SECONDS, table?.turnSeconds, 30),
    rising: table?.rising === true,
  };
}

/** Who could sit down, in the order in which they would come. */
function lineUp(): BotName[] {
  const names: BotName[] = [];
  while (names.length < SEAT_COUNT - 1) names.push(nextBot(BOT_NAMES.filter((name) => !names.includes(name)), names, (max) => Math.floor(Math.random() * max)));
  return names;
}

/** Choices for a new table. With bots only it starts right away, with friends it opens a lobby first. */
export function TableSetup({ friends = false, onBack }: { friends?: boolean; onBack: () => void }) {
  const t = useText();
  const [choice, setChoice] = useState(lastChoice);
  const [rivals] = useState(lineUp);
  const [count, setCount] = useState(friends ? 0 : choice.opponents);
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { skill, startingChips, smallBlind, turnSeconds, rising } = choice;
  const change = (next: Partial<TableChoice>) => setChoice({ ...choice, ...next });

  const open = async () => {
    setBusy(true);
    setProblem(null);
    updateSettings({ table: { ...choice, ...(!friends && { opponents: count }) } });
    const venue = VENUES.find((known) => known === getSettings().venue) ?? 'saloon';
    const bots = Array.from({ length: count }, (_, i) => (skill === 'mixed' ? (MIX[i]!) : skill));
    try {
      const { tableId } = await ask<{ tableId: string }>((socket, ack) =>
        socket.emit('table:create', { bots, names: rivals.slice(0, count), startingChips, smallBlind, turnSeconds, rising, venue, startNow: !friends } satisfies CreateTable, ack),
      );
      navigate(tablePath(tableId));
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  };

  return (
    <div className="setup">
      <Faces label={friends ? t.botsAtTable : t.opponents} rivals={rivals} nobody={friends} value={count} onChange={setCount} />
      <Choice label={t.difficulty} options={SKILLS.map((value) => ({ value, label: t.levels[value] }))} value={skill} onChange={(next) => change({ skill: next })} />
      <p className="rules">
        {t.rulesSummary(t.chips(startingChips), t.blindPair(smallBlind).replaceAll(' ', '\u00a0'), turnSeconds, rising)}
        <button type="button" className="link" aria-label={t.changeRules} onClick={() => setChanging(true)}>{t.change}</button>
      </p>
      <Problem>{problem}</Problem>
      <div className="actions">
        <Button look="ember" disabled={busy} onClick={() => void open()}>{friends ? t.open : t.start}</Button>
        <Button look="quiet" onClick={onBack}>{t.back}</Button>
      </div>
      {changing && (
        <Dialog title={t.rules} onClose={() => setChanging(false)}>
          <Choice label={t.starting} options={STARTING_CHIPS.map((value) => ({ value, label: t.chips(value) }))} value={startingChips} onChange={(next) => change({ startingChips: next })} />
          <Choice label={t.blinds} options={SMALL_BLINDS.map((value) => ({ value, label: t.blindPair(value) }))} value={smallBlind} onChange={(next) => change({ smallBlind: next })} />
          <TurnTimer value={turnSeconds} onChange={(next) => change({ turnSeconds: next })} />
          <RisingBlinds checked={rising} onChange={(next) => change({ rising: next })} />
        </Dialog>
      )}
    </div>
  );
}

/** How many bots to play against, shown as the faces that will sit down. */
function Faces({ label, rivals, nobody, value, onChange }: {
  label: string;
  rivals: readonly BotName[];
  nobody: boolean;
  value: number;
  onChange: (value: number) => void;
}) {
  const t = useText();
  const name = useId();
  const row = useRef<HTMLDivElement>(null);
  // The button that led here is gone, so the keyboard goes on from the first choice.
  useEffect(() => row.current?.querySelector<HTMLInputElement>(':checked')?.focus({ preventScroll: true }), []);
  const counts = Array.from({ length: SEAT_COUNT - (nobody ? 0 : 1) }, (_, i) => i + (nobody ? 0 : 1));
  return (
    <fieldset className="faces">
      <legend>{label} <span aria-hidden>{value}</span></legend>
      <div ref={row}>
        {counts.map((count) => (
          <label key={count} data-in={count > 0 && count <= value ? true : undefined}>
            <input
              type="radio" name={name} aria-label={String(count)} checked={count === value}
              onChange={() => {
                audio.play('ui-tap');
                onChange(count);
              }}
            />
            {count === 0 ? <span aria-hidden>0</span> : <img src={maskPicture(BOTS[rivals[count - 1]!].mask, false)} alt="" />}
          </label>
        ))}
      </div>
      <p>{value > 0 ? t.versus(rivals.slice(0, value)) : t.noBots}</p>
    </fieldset>
  );
}
