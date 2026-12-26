import type { TableView } from '@poker/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Table, type TableSnapshot } from '../src/table.ts';
import { ann, ben, onState, settings, setup } from './table-setup.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const eve = { id: 'eve', username: 'Eve' };
const seat = ({ id, username }: typeof ann, stack = 1000) => ({ id, name: username, kind: 'human', level: null, stack, away: false }) as const;
const stored = (seats: TableSnapshot['seats'], more: Partial<TableSnapshot> = {}): Table =>
  new Table({ id: 'aaaaaa', settings, hostId: 'ann', started: false, button: null, handNumber: 0, seats, ...more }, setup().hooks);

function watch(table: Table, user: typeof ann) {
  const seen: TableView[] = [];
  const closed = vi.fn();
  const stop = table.enter(user, { ...onState((view) => { seen.push(view); }), closed });
  return { stop, closed, latest: () => seen.at(-1)! };
}
const hostOf = (view: TableView) => view.seats.find((s) => s?.isHost)?.name;

describe('the host', () => {
  it('is replaced after a minute without a connection, and gets the table back when they return', async () => {
    const table = stored([seat(ann), seat(ben)]);
    const host = watch(table, ann);
    const guest = watch(table, ben);
    host.stop();
    await vi.advanceTimersByTimeAsync(50_000);
    expect(hostOf(guest.latest())).toBe('Ann');
    expect(() => { table.start('ben'); }).toThrow('Only the host');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(guest.latest().you.isHost).toBe(true);
    table.start('ben');

    const back = watch(table, ann);
    expect(back.latest().you.isHost).toBe(true);
    expect(guest.latest().you.isHost).toBe(false);
  });

  it('stays the host after a short interruption', async () => {
    const table = stored([seat(ann), seat(ben)]);
    const guest = watch(table, ben);
    watch(table, ann).stop();
    await vi.advanceTimersByTimeAsync(59_000);
    watch(table, ann);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(hostOf(guest.latest())).toBe('Ann');
  });

  it('can be taken off the table for good by whoever stands in, so a game can end without them', async () => {
    const table = stored([seat(ann), seat(ben), seat(eve, 0)], { started: true });
    const guest = watch(table, ben);
    watch(table, eve);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(guest.latest().phase).toBe('waiting');
    table.removeSeat('ben', 0);
    expect(guest.latest().phase).toBe('over');
    table.restart('ben');
    expect(guest.latest().phase).toBe('playing');
    // The chair and the role are gone. Coming back makes them a guest like anyone else.
    expect(watch(table, ann).latest().you.isHost).toBe(false);
  });

  it('is still the real one after a server restart', async () => {
    const table = stored([seat(ann), seat(ben)]);
    const guest = watch(table, ben);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(guest.latest().you.isHost).toBe(true);
    expect(table.snapshot().hostId).toBe('ann');
  });

  it('exists after a server restart even if they were only waiting for a seat', () => {
    const bots = ['Dusty', 'Colt'].map((name) => ({ id: `bot:${name}`, name, kind: 'bot', level: 'easy', stack: 1000, away: false }) as const);
    const table = stored([...bots, seat(ben)], { hostId: 'gone' });
    expect(watch(table, ben).latest().you.isHost).toBe(true);
    expect(watch(stored(bots, { hostId: 'gone' }), eve).latest().you.isHost).toBe(true);
  });
});

describe('the scene', () => {
  it('can be changed by anyone at the table, also while they wait for a seat, and changes for everyone', async () => {
    const table = stored([...Array.from({ length: 8 }, (_, i) => seat({ id: `p${i}`, username: `Player${i}` }))], { hostId: 'p0' });
    const host = watch(table, { id: 'p0', username: 'Player0' });
    const waiting = watch(table, eve);
    expect(host.latest().venue).toBe('saloon');
    expect(waiting.latest().you.seat).toBeNull();

    table.setVenue('eve', 'train');
    // Whoever did it does not need to be told.
    expect(host.latest()).toMatchObject({ venue: 'train', movedBy: 'Eve' });
    expect(waiting.latest()).toMatchObject({ venue: 'train', movedBy: null });
    expect(() => { table.setVenue('nobody', 'lodge'); }).toThrow('You do not have a seat');

    // It needs a moment to change on every screen.
    expect(() => { table.setVenue('p0', 'lodge'); }).toThrow('only just changed');
    table.setVenue('p0', 'train');
    expect(host.latest().movedBy).toBe('Eve');
    await vi.advanceTimersByTimeAsync(4000);
    table.setVenue('p0', 'lodge');
    expect(waiting.latest()).toMatchObject({ venue: 'lodge', movedBy: 'Player0' });
  });

  it('is still the same after a server restart', () => {
    const table = stored([seat(ann)]);
    watch(table, ann);
    table.setVenue('ann', 'riverboat');
    expect(watch(new Table(table.snapshot(), setup().hooks), ann).latest()).toMatchObject({ venue: 'riverboat', movedBy: null });
  });

  it('can be picked for a new table', () => {
    const table = Table.create('aaaaaa', ann, settings, [], setup().hooks, 'lodge');
    expect(watch(table, ann).latest().venue).toBe('lodge');
  });
});

describe('a server restart', () => {
  it('keeps the chips of people who are waiting for a seat', () => {
    const people = Array.from({ length: 8 }, (_, i) => seat({ id: `p${i}`, username: `Player${i}` }));
    const table = stored(people, { hostId: 'p0', gone: { eve: 40 } });
    expect(watch(table, eve).latest().you.queue).toBe(1);
    const again = stored(people, table.snapshot());
    again.leave('p3');
    expect(watch(again, eve).latest().seats[3]).toMatchObject({ name: 'Eve', stack: 40 });
  });

  it('does not leave someone on a break who only lost the connection', async () => {
    const table = stored([seat(ann), seat(ben)]);
    const host = watch(table, ann);
    const guest = watch(table, ben);
    table.start('ann');
    guest.stop();
    await vi.advanceTimersByTimeAsync(8000);
    table.playerActs('ann', host.latest().hand!.turn!.id, { type: 'call' });
    // Now it is up to Ben, whose time runs out.
    await vi.advanceTimersByTimeAsync(20_000);
    expect(host.latest().seats[1]).toMatchObject({ away: true, connected: false });
    const restarted = new Table(table.snapshot(), setup().hooks);
    expect(watch(restarted, ben).latest().you.away).toBe(false);
  });
});

it('tells every other window of someone who leaves', () => {
  const table = stored([seat(ann), seat(ben)]);
  const [one, two] = [watch(table, ben), watch(table, ben)];
  one.stop();
  table.leave('ben');
  expect(one.closed).not.toHaveBeenCalled();
  expect(two.closed).toHaveBeenCalledExactlyOnceWith('You left this table in another window.');
});
