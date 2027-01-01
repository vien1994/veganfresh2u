import type { LastTime } from '../db/workouts';
import { relativeDay } from '../domain/dates';
import { topSet, type ExerciseKind, type SetValues } from '../domain/training';
import { formatDuration, formatWeight, type WeightUnit } from '../domain/units';

const METERS_PER_MILE = 1609.344;
export const distanceUnit = (unit: WeightUnit) => (unit === 'lb' ? 'mi' : 'km');
export const toMeters = (n: number, unit: WeightUnit) => n * (unit === 'lb' ? METERS_PER_MILE : 1000);
export const formatDistance = (m: number, unit: WeightUnit) => String(+(m / (unit === 'lb' ? METERS_PER_MILE : 1000)).toFixed(2));

export function describeSet(s: SetValues, kind: ExerciseKind, unit: WeightUnit): string {
  if (kind === 'cardio') return [s.seconds ? formatDuration(s.seconds) : null, s.meters ? `${formatDistance(s.meters, unit)} ${distanceUnit(unit)}` : null].filter(Boolean).join(', ') || '–';
  if (kind === 'time') return s.seconds ? `${s.seconds} s` : '–';
  if (kind === 'bodyweight') return `${s.weightKg ? `+${formatWeight(s.weightKg, unit)} ${unit} × ` : ''}${s.reps ?? 0}${s.weightKg ? '' : ' reps'}`;
  return `${formatWeight(s.weightKg ?? 0, unit)} × ${s.reps ?? 0}`;
}

/** Several sets on one line, naming a weight once: "130 × 9, 8, 7, 120 × 10". */
export function describeSets(sets: SetValues[], kind: ExerciseKind, unit: WeightUnit): string {
  return sets.map((s, i) => {
    const same = i > 0 && kind !== 'time' && kind !== 'cardio' && (s.weightKg ?? 0) > 0 && sets[i - 1]!.weightKg === s.weightKg;
    return same ? String(s.reps ?? 0) : describeSet(s, kind, unit);
  }).join(', ');
}

export const slotSummary = (s: { sets: number; repMin: number; repMax: number; kind: ExerciseKind }) =>
  s.kind === 'cardio' ? `${s.repMin}–${s.repMax} min`
  : `${s.sets} × ${s.repMin === s.repMax ? s.repMin : `${s.repMin}–${s.repMax}`}${s.kind === 'time' ? ' s' : ''}`;

export const describeExercise = (e: { muscle: string; equipment: string }) => (e.muscle === e.equipment ? e.muscle : `${e.muscle}, ${e.equipment.toLowerCase()}`);

/** The headline of a session: its heaviest set, longest hold, or distance. */
export function describeBest(sets: SetValues[], kind: ExerciseKind, unit: WeightUnit): string {
  const far = (s: SetValues) => (kind === 'cardio' ? s.meters ?? s.seconds ?? 0 : s.seconds ?? 0);
  const best = kind === 'weight' || kind === 'bodyweight' ? topSet(sets) : sets.reduce<SetValues | null>((a, b) => (!a || far(b) > far(a) ? b : a), null);
  if (!best) return '';
  return kind === 'weight' ? `${formatWeight(best.weightKg ?? 0, unit)} ${unit} × ${best.reps ?? 0}` : describeSet(best, kind, unit);
}

/** How the heaviest set moved: in weight or, at the same weight, in reps. */
export function describeChange(from: SetValues, to: SetValues, unit: WeightUnit): { text: string; up: boolean } {
  const kg = (to.weightKg ?? 0) - (from.weightKg ?? 0), reps = (to.reps ?? 0) - (from.reps ?? 0);
  const by = Math.abs(kg) > 0.01 ? kg : reps;
  if (!by) return { text: 'Steady', up: false };
  const amount = by === kg ? `${formatWeight(Math.abs(kg), unit)} ${unit}` : `${Math.abs(reps)} ${Math.abs(reps) === 1 ? 'rep' : 'reps'}`;
  return { text: `${by > 0 ? 'Up' : 'Down'} ${amount}`, up: by > 0 };
}

export const describeLast = (last: LastTime | undefined, kind: ExerciseKind, unit: WeightUnit) =>
  (last ? `${describeBest(last.sets, kind, unit)}, ${relativeDay(last.day)}` : 'Not tried yet');

type Goal = { kind: ExerciseKind; goal_weight_kg: number | null; goal_reps: number | null };

/** What a goal counts: "1 rep", "90 seconds". */
export const countOf = (n: number, kind: ExerciseKind) => `${n} ${kind === 'time' ? 'second' : 'rep'}${n === 1 ? '' : 's'}`;

export function describeGoal(e: Goal, unit: WeightUnit): string {
  if (e.goal_reps == null) return '';
  const count = countOf(e.goal_reps, e.kind);
  return e.goal_weight_kg != null ? `${formatWeight(e.goal_weight_kg, unit)} ${unit} for ${count}` : count;
}

/** "135 / 225 lb for 1 rep" */
export const describeGoalProgress = (e: Goal, best: number, unit: WeightUnit) =>
  `${e.goal_weight_kg != null ? formatWeight(best, unit) : best} / ${describeGoal(e, unit)}`;
