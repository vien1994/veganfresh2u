import { describe, expect, it } from 'vitest';
import { formatHours, sleepByDay, weighInsToAdd, workoutName, workoutsOnce } from '../src/domain/health';

const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime();
const HOUR = 3_600_000;

describe('sleep', () => {
  it('counts a night to the day of waking up, without time awake', () => {
    const d = sleepByDay([{ start: at(10, 23), end: at(11, 7), awakeMs: HOUR / 2 }]);
    expect([...d]).toEqual([['2026-12-11', 7.5 * HOUR]]);
  });
  it('counts a night two apps reported once, and prefers the one that knows when you were awake', () => {
    const watch = { start: at(10, 23, 10), end: at(11, 6, 40), awakeMs: HOUR / 2 }, phone = { start: at(10, 22), end: at(11, 7), awakeMs: null };
    expect(sleepByDay([phone, watch]).get('2026-12-11')).toBe(7 * HOUR);
    expect(sleepByDay([watch, phone]).get('2026-12-11')).toBe(7 * HOUR);
  });
  it('adds a nap', () => {
    expect(sleepByDay([{ start: at(10, 23), end: at(11, 6), awakeMs: null }, { start: at(11, 14), end: at(11, 15), awakeMs: null }]).get('2026-12-11')).toBe(8 * HOUR);
  });
  it('reads naturally', () => expect([7.2 * HOUR, 7 * HOUR, HOUR / 2, 0].map(formatHours)).toEqual(['7 h 12 min', '7 h', '30 min', '0 min']));
});

describe('watch workouts', () => {
  const w = (start: number, end: number, app: string) => ({ start, end, type: 56, title: null, app });
  it('shows one that two apps shared once', () => {
    expect(workoutsOnce([w(at(10, 7), at(10, 7, 30), 'a'), w(at(10, 7, 1), at(10, 7, 32), 'b'), w(at(10, 18), at(10, 19), 'a')]).map((x) => x.app)).toEqual(['b', 'a']);
  });
  it('names it', () => expect([{ type: 56, title: null }, { type: 56, title: 'Morning run' }, { type: 999, title: ' ' }].map(workoutName)).toEqual(['Run', 'Morning run', 'Workout']));
});

describe('weigh-ins from a scale', () => {
  const r = (day: number, h: number, kg: number) => ({ at: at(day, h), kg });
  const logged = (o: Record<string, number>) => new Map(Object.entries(o));
  it('takes the last reading of a day, and skips ones that cannot be a person', () => {
    expect(weighInsToAdd([r(10, 20, 81), r(10, 7, 80), r(11, 7, 6), r(12, 7, 79)], logged({}), {}).write).toEqual([{ day: '2026-12-10', kg: 81 }, { day: '2026-12-12', kg: 79 }]);
  });
  it('never replaces a typed weight', () => {
    expect(weighInsToAdd([r(10, 7, 80)], logged({ '2026-12-10': 79.5 }), {}).write).toEqual([]);
    // Typed over one that came from the scale.
    expect(weighInsToAdd([r(10, 7, 80), r(10, 9, 80.4)], logged({ '2026-12-10': 79.5 }), { '2026-12-10': 80 }).write).toEqual([]);
  });
  it('updates its own weigh-in when you step on again', () => {
    expect(weighInsToAdd([r(10, 7, 80), r(10, 9, 80.4)], logged({ '2026-12-10': 80 }), { '2026-12-10': 80 })).toEqual({ write: [{ day: '2026-12-10', kg: 80.4 }], seen: { '2026-12-10': 80.4 } });
  });
  it('does not bring back one that was deleted, and writes nothing twice', () => {
    expect(weighInsToAdd([r(10, 7, 80)], logged({}), { '2026-12-10': 80 }).write).toEqual([]);
    expect(weighInsToAdd([r(10, 7, 80)], logged({ '2026-12-10': 80 }), { '2026-12-10': 80 }).write).toEqual([]);
  });
});
