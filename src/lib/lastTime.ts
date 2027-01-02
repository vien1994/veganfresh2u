import { recordsFrom, type Records, type Session, type WorkoutExercise } from '../db/workouts';
import type { WeightUnit } from '../domain/units';
import { describeSets } from './training';

/** An exercise before the day being logged: its records, and its latest session. */
export type Past = { records: Records; last: Session | undefined };

export const pastFrom = (sessions: Session[]): Past => ({ records: recordsFrom(sessions), last: sessions[0] });

/** One line under the exercise: what happened last time. Never what should happen now. */
export const lastLine = (x: WorkoutExercise, past: Past, unit: WeightUnit) =>
  (past.last ? `Last time ${describeSets(past.last.sets, x.exercise.kind, unit)}` : 'First time');

export const working = (x: WorkoutExercise) => x.sets.filter((s) => s.done && !s.warmup);
const lastWarmup = (x: WorkoutExercise) => x.sets.filter((s) => s.done && s.warmup).pop();
const sameSetLastTime = (x: WorkoutExercise, past: Past) => past.last?.sets[working(x).length] ?? past.last?.sets[past.last.sets.length - 1];

/** The weight to start from: what was used today, else last time. Reps are never filled in. */
export const startWeight = (x: WorkoutExercise, past: Past) =>
  working(x).pop()?.weightKg ?? sameSetLastTime(x, past)?.weightKg ?? lastWarmup(x)?.weightKg ?? null;

/** What the same set got last time, if there was one. */
export const repsLastTime = (x: WorkoutExercise, past: Past) => sameSetLastTime(x, past)?.reps ?? null;
