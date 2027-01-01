import * as Haptics from 'expo-haptics';
import { useOverlays } from '../components/overlays';
import { loadPending, savePending } from '../db/settings';
import {
  clearDay, dayLog, exerciseSessions, listExercises, logSet, newRecord, recordsFrom, removeFromDay, removeSet, setTargets, slotsFor, updateSet,
  type Plan, type Slot, type Targets, type WorkoutExercise, type WorkoutSet,
} from '../db/workouts';
import type { Day } from '../domain/dates';
import type { SetValues } from '../domain/training';
import { useData } from './data';
import type { Picked } from './handoff';
import { dataChanged, useLive } from './live';
import { describeSet } from './training';
import { planFor, working, type Past } from './workoutPlan';

const slotOf = (x: WorkoutExercise): Slot => ({
  exerciseId: x.exercise.id, name: x.exercise.name, kind: x.exercise.kind, sets: x.targetSets, repMin: x.repMin, repMax: x.repMax, restSeconds: x.restSeconds,
});

/**
 * One day's training: what was logged, and the exercises lined up with nothing logged yet.
 * Workouts and Timer both read and write through this, so they always show the same day. Exercises are told apart by `exercise.id`.
 */
export function useDayLog(day: Day) {
  const { db, settings: { unit } } = useData();
  const { toast } = useOverlays();
  const data = useLive(async () => {
    const log = await dayLog(db, day);
    const pending = await loadPending(db, day);
    const known = new Map((await listExercises(db)).map((e) => [e.id, e]));
    const logged = new Map(log.exercises.map((x) => [x.exercise.id, x]));
    const lined = new Set(pending.slots.map((s) => s.exerciseId));
    // Lined-up exercises keep their place once they have sets, so cards never jump while you type.
    const waiting = pending.slots.filter((s) => known.has(s.exerciseId)).map((s): WorkoutExercise => logged.get(s.exerciseId) ?? ({
      id: -s.exerciseId, exercise: known.get(s.exerciseId)!, targetSets: s.sets, repMin: s.repMin, repMax: s.repMax, restSeconds: s.restSeconds, sets: [],
    }));
    const exercises = [...log.exercises.filter((x) => !lined.has(x.exercise.id)), ...waiting];
    const past = new Map<number, Past>(await Promise.all(exercises.map(async (x) =>
      [x.exercise.id, planFor(x, await exerciseSessions(db, x.exercise.id, { limit: 200, before: day }), unit)] as const)));
    return { day, name: log.name, exercises, past, pending };
  }, [db, day, unit]);

  return {
    // While another day loads, the old one must not take its taps.
    data: data?.day === day ? data : undefined,
    /** Lines exercises up for this day. Returns their ids. */
    async add(picked: Picked): Promise<number[]> {
      const slots = 'plan' in picked ? picked.plan.slots : await slotsFor(db, picked.exercises);
      const pending = await loadPending(db, day);
      const plan = 'plan' in picked ? picked.plan : null;
      await savePending(db, {
        day, slots: [...pending.slots, ...slots.filter((s) => !pending.slots.some((p) => p.exerciseId === s.exerciseId))],
        routine: plan?.id != null && plan.name ? { id: plan.id, name: plan.name } : pending.routine,
      });
      dataChanged();
      return slots.map((s) => s.exerciseId);
    },
    async log(x: WorkoutExercise, values: SetValues, warmup: boolean, timed?: { startedAt: number; endedAt: number }) {
      const before = data?.past.get(x.exercise.id)?.records;
      const { kind } = x.exercise;
      await logSet(db, { day, slot: slotOf(x), values, warmup, timed, routine: data?.pending.routine });
      dataChanged();
      // A set must beat earlier sets today as well as history, or every set after a record repeats it.
      const earlier = working(x);
      const record = !warmup && before ? newRecord(kind, values, before) : null;
      if (record && (!earlier.length || newRecord(kind, values, recordsFrom([{ workoutId: 0, day, sets: earlier }])))) {
        toast(`New record: ${record.toLowerCase()}, ${describeSet(values, kind, unit)}`);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    },
    async save(s: WorkoutSet) { await updateSet(db, day, s); dataChanged(); },
    async deleteSet(s: WorkoutSet) { await removeSet(db, day, s.id); dataChanged(); },
    async remove(x: WorkoutExercise) {
      const pending = await loadPending(db, day);
      await savePending(db, { ...pending, slots: pending.slots.filter((s) => s.exerciseId !== x.exercise.id) });
      if (x.sets.length) await removeFromDay(db, day, x.exercise.id);
      dataChanged();
    },
    /** Drops the exercises that never got a set. Returns a way to put them back. */
    async dropEmpty(): Promise<() => Promise<void>> {
      const before = await loadPending(db, day);
      await savePending(db, { day, slots: [], routine: null });
      dataChanged();
      return async () => { await savePending(db, before); dataChanged(); };
    },
    async clear() { await savePending(db, { day, slots: [], routine: null }); await clearDay(db, day); dataChanged(); },
    async setTargets(x: WorkoutExercise, t: Targets) {
      const pending = await loadPending(db, day);
      await savePending(db, { ...pending, slots: pending.slots.map((s) => (s.exerciseId === x.exercise.id ? { ...s, ...t } : s)) });
      if (x.sets.length) await setTargets(db, day, x.exercise.id, t);
      dataChanged();
    },
    asPlan: (): Plan => ({ id: null, name: null, slots: (data?.exercises ?? []).filter((x) => x.sets.length).map((x) => ({ ...slotOf(x), sets: Math.max(1, working(x).length) })) }),
  };
}

