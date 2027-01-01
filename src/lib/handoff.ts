import type { Food, Meal } from '../domain/food';
import type { Day } from '../domain/dates';
import type { Exercise } from '../db/workouts';

/** The food being logged. Search results are not in the database yet, so a route id cannot carry them. */
type Draft = { food: Food; day: Day; meal: Meal };
let draft: Draft | null = null;
export const setDraft = (d: Draft) => { draft = d; };
export const getDraft = () => draft;

/** Who asked for an exercise. Cleared once used, so a stale screen never receives a pick. */
let onPick: ((e: Exercise[]) => void) | null = null;
export const askForExercises = (cb: (e: Exercise[]) => void) => { onPick = cb; };
export const answerExercises = (e: Exercise[]) => { onPick?.(e); onPick = null; };

let onCreated: ((e: Exercise) => void) | null = null;
export const askForNewExercise = (cb: (e: Exercise) => void) => { onCreated = cb; };
export const answerNewExercise = (e: Exercise) => { onCreated?.(e); onCreated = null; };
