import type { Food, Meal } from '../domain/food';
import type { Day } from '../domain/dates';
import type { Exercise, Plan } from '../db/workouts';

/** The food being logged. Search results are not in the database yet, so a route id cannot carry them. */
type Draft = { food: Food; day: Day; meal: Meal };
let draft: Draft | null = null;
export const setDraft = (d: Draft) => { draft = d; };
export const getDraft = () => draft;

/** A picker's answer: some exercises, or a whole saved or past workout. */
export type Picked = { exercises: Exercise[] } | { plan: Plan };
/** Who asked, by ticket. One picker can lead to another, so each answer has to reach its own screen. */
const waiting = new Map<string, (p: Picked) => void>();
let tickets = 0;
export function askForExercises(cb: (p: Picked) => void): string {
  const ticket = String(++tickets);
  waiting.set(ticket, cb);
  return ticket;
}
export function answerExercises(ticket: string | undefined, p: Picked) {
  if (!ticket) return;
  waiting.get(ticket)?.(p);
  waiting.delete(ticket);
}

let onCreated: ((e: Exercise) => void) | null = null;
export const askForNewExercise = (cb: (e: Exercise) => void) => { onCreated = cb; };
export const answerNewExercise = (e: Exercise) => { onCreated?.(e); onCreated = null; };
