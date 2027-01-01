import { useRouter } from 'expo-router';
import type { Program } from '../db/exercises';
import { addProgram, startWorkout, type LastTime, type Plan } from '../db/workouts';
import { relativeDay } from '../domain/dates';
import type { SetValues, ExerciseKind } from '../domain/training';
import { formatDuration, formatWeight, type WeightUnit } from '../domain/units';
import { useData } from './data';
import { dataChanged } from './live';

export function useTraining() {
  const router = useRouter();
  const { db } = useData();
  return {
    async start(plan: Plan | null) {
      await startWorkout(db, plan);
      dataChanged();
      router.push('/workout');
    },
    async install(program: Program) {
      await addProgram(db, program);
      dataChanged();
    },
  };
}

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

/** A set with how long it took, when that was timed. */
export const describeTimed = (s: SetValues, kind: ExerciseKind, unit: WeightUnit) =>
  `${describeSet(s, kind, unit)}${s.seconds && (kind === 'weight' || kind === 'bodyweight') ? ` in ${formatDuration(s.seconds)}` : ''}`;

export const slotSummary = (s: { sets: number; repMin: number; repMax: number; kind: ExerciseKind }) =>
  s.kind === 'cardio' ? `${s.repMin}–${s.repMax} min`
  : `${s.sets} × ${s.repMin === s.repMax ? s.repMin : `${s.repMin}–${s.repMax}`}${s.kind === 'time' ? ' s' : ''}`;

export const describeExercise = (e: { muscle: string; equipment: string }) => (e.muscle === e.equipment ? e.muscle : `${e.muscle}, ${e.equipment.toLowerCase()}`);

/** The headline of a session: its heaviest set, longest hold, or distance. */
export function describeBest(sets: SetValues[], kind: ExerciseKind, unit: WeightUnit): string {
  const score = (s: SetValues) => (kind === 'cardio' ? s.meters ?? s.seconds ?? 0 : kind === 'time' ? s.seconds ?? 0 : (s.weightKg ?? 0) * 1000 + (s.reps ?? 0));
  const best = sets.reduce<SetValues | null>((a, b) => (!a || score(b) > score(a) ? b : a), null);
  if (!best) return '';
  return kind === 'weight' ? `${formatWeight(best.weightKg ?? 0, unit)} ${unit} × ${best.reps ?? 0}` : describeSet(best, kind, unit);
}

export const describeLast = (last: LastTime | undefined, kind: ExerciseKind, unit: WeightUnit) =>
  (last ? `${describeBest(last.sets, kind, unit)}, ${relativeDay(last.day)}` : 'Not tried yet');
