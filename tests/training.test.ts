import { describe, expect, it } from 'vitest';
import { incrementKg, nameForMuscles, planNext, platesPerSide, topSet, trend } from '../src/domain/training';
import { formatWeight, toKg } from '../src/domain/units';
import { addDays, dayRange, daysBetween, weekStart } from '../src/domain/dates';
import { describeChange, describeSets } from '../src/lib/training';

const lb = (n: number) => toKg(n, 'lb');
const session = (weight: number, ...reps: number[]) => reps.map((r) => ({ weightKg: weight ? lb(weight) : null, reps: r }));
const plan = (sessions: ReturnType<typeof session>[], extra = {}) =>
  planNext({ sessions, sets: 3, repMin: 5, repMax: 8, stepKg: lb(5), unit: 'lb', ...extra });
const shown = (p: ReturnType<typeof planNext>) => p.sets.map((s) => `${s.weightKg == null ? 'bw' : formatWeight(s.weightKg, 'lb')}x${s.reps}`);

describe('progression', () => {
  it('starts empty with no history', () => expect(plan([])).toMatchObject({ action: 'start', weightKg: null }));
  it('adds weight once every set hits the top of the range', () => {
    const p = plan([session(135, 8, 8, 8)]);
    expect(p.action).toBe('add-weight');
    expect(shown(p)).toEqual(['140x5', '140x5', '140x5']);
  });
  it('asks for one more rep per set until then', () => {
    const p = plan([session(135, 8, 7, 6)]);
    expect(p.action).toBe('add-reps');
    expect(shown(p)).toEqual(['135x8', '135x8', '135x7']);
  });
  it('does not add weight if a set was skipped', () => expect(plan([session(135, 8, 8)]).action).toBe('add-reps'));
  it('judges by the top weight when lighter sets followed', () => {
    expect(plan([[...session(185, 5), ...session(135, 8, 8)]]).weightKg).toBeCloseTo(lb(185));
  });
  it('drops 10% after three sessions without progress', () => {
    const p = plan([session(200, 6, 5, 5), session(200, 6, 5, 5), session(200, 6, 6, 5)]);
    expect(p.action).toBe('reduce');
    expect(formatWeight(p.weightKg!, 'lb')).toBe('180');
  });
  it('does not drop the weight when one rep short of moving up', () => {
    expect(plan([session(135, 8, 8, 7), session(135, 8, 7, 8), session(135, 8, 8, 7)]).action).toBe('add-reps');
  });
  it('only suggests barbell loads that pairs of plates can make', () => {
    const stalled = [session(185, 5, 5, 5), session(185, 5, 5, 5), session(185, 5, 5, 5)];
    expect(formatWeight(plan(stalled, { barbell: true }).weightKg!, 'lb')).toBe('165');
    expect(formatWeight(plan(stalled).weightKg!, 'lb')).toBe('167.5');
  });
  it('does not call it a stall while reps still climb', () => {
    expect(plan([session(200, 6, 6, 5), session(200, 6, 5, 5), session(200, 5, 5, 5)]).action).toBe('add-reps');
  });
  it('keeps unloaded bodyweight moves climbing in reps', () => {
    expect(shown(plan([session(0, 8, 8, 8)], { bodyweight: true }))).toEqual(['bwx9', 'bwx9', 'bwx9']);
  });
  it('takes bigger jumps on lower-body barbell lifts', () => {
    expect(formatWeight(incrementKg('Barbell', 'Quads', 'lb'), 'lb')).toBe('10');
    expect(incrementKg('Dumbbell', 'Chest', 'kg')).toBe(2.5);
  });
});

it('finds the heaviest set, then the one with most reps', () => {
  const [a, b, c] = [{ weightKg: 100, reps: 5 }, { weightKg: 100, reps: 7 }, { weightKg: 80, reps: 20 }];
  expect(topSet([a!, b!, c!])).toBe(b);
  expect(topSet([{ weightKg: null, reps: 12 }, { weightKg: null, reps: 15 }])).toEqual({ weightKg: null, reps: 15 });
  expect(topSet([{ weightKg: 100, reps: null }])).toBeNull();
});

it('loads the bar', () => {
  expect(platesPerSide(lb(225), 'lb')).toEqual({ plates: [45, 45], left: 0 });
  expect(platesPerSide(lb(190), 'lb').plates).toEqual([45, 25, 2.5]);
  expect(platesPerSide(100, 'kg').plates).toEqual([25, 15]);
  expect(platesPerSide(lb(45), 'lb').plates).toEqual([]);
});

it('shows pounds without conversion noise', () => {
  for (const w of [2.5, 45, 135, 187.5, 225, 405]) expect(formatWeight(lb(w), 'lb')).toBe(String(w));
});

it('smooths weigh-ins over the past week only', () => {
  expect(trend([{ day: 0, value: 80 }, { day: 1, value: 82 }, { day: 10, value: 90 }])).toEqual([80, 81, 90]);
});

it('counts calendar days across clock changes', () => {
  expect(addDays('2026-03-07', 1)).toBe('2026-03-08');
  expect(addDays('2026-10-31', 2)).toBe('2026-11-02');
  expect(daysBetween('2026-03-01', '2026-04-01')).toBe(31);
  expect(dayRange('2026-12-30', '2027-01-02')).toHaveLength(4);
  expect(weekStart('2027-01-03')).toBe('2026-12-28');
  expect(weekStart('2026-12-28')).toBe('2026-12-28');
});

it('names a workout by what it trained most', () => {
  expect(nameForMuscles(['Quads', 'Calves', 'Hamstrings'])).toBe('Legs');
  expect(nameForMuscles(['Biceps', 'Chest', 'Chest', 'Triceps', 'Chest'])).toBe('Chest and arms');
  expect(nameForMuscles(['Chest', 'Chest', 'Chest', 'Back', 'Back', 'Core'])).toBe('Chest, back and core');
  expect(nameForMuscles(['Chest', 'Back', 'Quads', 'Core'])).toBe('Full body');
  expect(nameForMuscles([])).toBe('Workout');
});

describe('describing a session', () => {
  const set = (weightKg: number | null, reps: number) => ({ weightKg, reps, seconds: null, meters: null });
  it('names a weight once while it stays the same', () => {
    expect(describeSets([set(60, 9), set(60, 8), set(55, 10), set(60, 5)], 'weight', 'kg')).toBe('60 × 9, 8, 55 × 10, 60 × 5');
    expect(describeSets([set(null, 20), set(null, 15)], 'bodyweight', 'kg')).toBe('20 reps, 15 reps');
  });
  it('says how the heaviest set moved', () => {
    expect(describeChange(set(60, 9), set(65, 6), 'kg')).toEqual({ text: 'Up 5 kg', up: true });
    expect(describeChange(set(60, 9), set(60, 10), 'kg')).toEqual({ text: 'Up 1 rep', up: true });
    expect(describeChange(set(60, 9), set(55, 12), 'kg')).toEqual({ text: 'Down 5 kg', up: false });
    expect(describeChange(set(60, 9), set(60, 9), 'kg').text).toBe('Steady');
  });
});
