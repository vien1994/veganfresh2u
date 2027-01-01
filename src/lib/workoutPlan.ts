import { recordsFrom, type Records, type Session, type WorkoutExercise } from '../db/workouts';
import { incrementKg, planNext, type Progression } from '../domain/training';
import { formatWeight, type WeightUnit } from '../domain/units';
import { describeSets, slotSummary } from './training';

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
function lastLine(x: WorkoutExercise, past: Past | undefined, unit: WeightUnit): string {
  return past?.last ? `Last time ${describeSets(past.last.sets, x.exercise.kind, unit)}` : 'First time';
}

function advice(x: WorkoutExercise, past: Past, unit: WeightUnit): string {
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
const lastWarmup = (x: WorkoutExercise) => x.sets.filter((s) => s.done && s.warmup).pop();
const sameSetLastTime = (x: WorkoutExercise, past: Past | undefined) => past?.last?.sets[working(x).length] ?? past?.last?.sets[past.last.sets.length - 1];

/** The weight to start from: what was used today, then the suggestion if wanted, then last time. Reps are never filled in. */
export const startWeight = (x: WorkoutExercise, past: Past | undefined, suggest: boolean) =>
  working(x).pop()?.weightKg ?? (suggest ? past?.plan.weightKg : null) ?? sameSetLastTime(x, past)?.weightKg ?? lastWarmup(x)?.weightKg ?? null;

/** One line under the exercise: what happened last time or, if wanted, the plan and what to go for. */
export const noteFor = (x: WorkoutExercise, past: Past, unit: WeightUnit, suggest: boolean) =>
  (suggest ? `${slotSummary({ sets: x.targetSets, repMin: x.repMin, repMax: x.repMax, kind: x.exercise.kind })}. ${advice(x, past, unit)}` : lastLine(x, past, unit));

/** The reps to go for on the next set, when suggestions are wanted. */
export const suggestedReps = (x: WorkoutExercise, past: Past | undefined, suggest: boolean) =>
  (suggest ? (past?.plan.sets[working(x).length] ?? past?.plan.sets[past.plan.sets.length - 1])?.reps ?? null : null);

/** Reps to centre the number grid on. `known` is false when there is no history to go by. */
export function repsNear(x: WorkoutExercise, past: Past | undefined): { reps: number; known: boolean } {
  const before = sameSetLastTime(x, past)?.reps;
  return before ? { reps: before, known: true } : { reps: working(x).pop()?.reps ?? 8, known: false };
}
