import { recordsFrom, type Records, type Session, type WorkoutExercise } from '../db/workouts';
import { incrementKg, planNext, type Progression, type SetValues } from '../domain/training';
import { formatWeight, type WeightUnit } from '../domain/units';
import { describeSets } from './training';

export type Past = { plan: Progression; records: Records; last: Session | undefined };

export function planFor(x: WorkoutExercise, sessions: Session[], unit: WeightUnit): Past {
  const { kind, equipment, muscle } = x.exercise;
  return {
    plan: planNext({
      sessions: kind === 'time' || kind === 'cardio' ? [] : sessions.map((s) => s.sets), sets: x.targetSets, repMin: x.repMin, repMax: x.repMax,
      stepKg: incrementKg(equipment, muscle, unit), unit, bodyweight: kind === 'bodyweight', barbell: equipment === 'Barbell',
    }),
    records: recordsFrom(sessions), last: sessions[0],
  };
}

/** What happened last time, with no opinion about what should happen now. */
export function lastLine(x: WorkoutExercise, past: Past | undefined, unit: WeightUnit): string {
  return past?.last ? `Last time ${describeSets(past.last.sets, x.exercise.kind, unit)}` : 'First time';
}

export function advice(x: WorkoutExercise, past: Past, unit: WeightUnit): string {
  const { kind } = x.exercise;
  const last = past.last && describeSets(past.last.sets, kind, unit);
  if (kind === 'time') return last ? `Last time ${last}. Hold a little longer.` : `Hold for ${x.repMin} to ${x.repMax} seconds.`;
  if (kind === 'cardio') return last ? `Last time ${last}` : `Aim for ${x.repMin} to ${x.repMax} minutes.`;
  const w = past.plan.weightKg != null ? `${formatWeight(past.plan.weightKg, unit)} ${unit}` : '';
  switch (past.plan.action) {
    case 'start': return kind === 'bodyweight' ? `First time. Aim for ${x.repMin} to ${x.repMax} reps.` : `First time. Pick a weight you could lift ${x.repMin + 2} times, and stop at ${x.repMin}.`;
    case 'add-weight': return `You hit ${x.repMax} reps on every set. Go up to ${w}.`;
    case 'reduce': return `No progress in 3 sessions. Drop to ${w} and build back up.`;
    default: return `Last time ${last}. Try for one more rep.`;
  }
}

export const working = (x: WorkoutExercise) => x.sets.filter((s) => s.done && !s.warmup);
/** Every planned set is done. Only means something when following targets. */
export const isComplete = (x: WorkoutExercise) => x.sets.length > 0 && x.sets.every((s) => s.done);

const lastWarmup = (x: WorkoutExercise) => x.sets.filter((s) => s.done && s.warmup).pop();
const sameSetLastTime = (x: WorkoutExercise, past: Past | undefined) => past?.last?.sets[working(x).length] ?? past?.last?.sets[past.last.sets.length - 1];

/** The weight most likely on the bar: what was used today, then last time. Reps are never guessed. */
export const likelyWeight = (x: WorkoutExercise, past: Past | undefined) =>
  working(x).pop()?.weightKg ?? sameSetLastTime(x, past)?.weightKg ?? lastWarmup(x)?.weightKg ?? null;

/** Reps to centre the number grid on. `known` is false when there is no history to go by. */
export function repsNear(x: WorkoutExercise, past: Past | undefined): { reps: number; known: boolean } {
  const before = sameSetLastTime(x, past)?.reps;
  return before ? { reps: before, known: true } : { reps: working(x).pop()?.reps ?? 8, known: false };
}

/** Starting numbers when following targets: the weight already used today, then the plan, then a warm-up's. */
export function nextSet(x: WorkoutExercise, past: Past | undefined): SetValues {
  const done = working(x);
  const used = done[done.length - 1];
  const slot = past?.plan.sets[done.length] ?? past?.plan.sets[past.plan.sets.length - 1];
  const before = sameSetLastTime(x, past);
  const { kind } = x.exercise;
  return {
    weightKg: used?.weightKg ?? slot?.weightKg ?? lastWarmup(x)?.weightKg ?? null, reps: slot?.reps ?? x.repMin,
    seconds: kind === 'time' ? used?.seconds ?? before?.seconds ?? x.repMin : kind === 'cardio' ? before?.seconds ?? x.repMin * 60 : null, meters: null,
  };
}
