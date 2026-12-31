import { useRouter } from 'expo-router';
import type { Program } from '../db/exercises';
import { addProgram, startWorkout, type Routine } from '../db/workouts';
import type { SetValues, ExerciseKind } from '../domain/training';
import { formatDuration, formatWeight, type WeightUnit } from '../domain/units';
import { useData } from './data';
import { dataChanged } from './live';

export function useTraining() {
  const router = useRouter();
  const { db } = useData();
  return {
    async start(routine: Routine | null) {
      await startWorkout(db, routine);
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

export const slotSummary = (s: { sets: number; repMin: number; repMax: number; kind: ExerciseKind }) =>
  s.kind === 'cardio' ? `${s.repMin}–${s.repMax} min`
  : `${s.sets} × ${s.repMin === s.repMax ? s.repMin : `${s.repMin}–${s.repMax}`}${s.kind === 'time' ? ' s' : ''}`;

export const describeExercise = (e: { muscle: string; equipment: string }) => (e.muscle === e.equipment ? e.muscle : `${e.muscle}, ${e.equipment.toLowerCase()}`);
