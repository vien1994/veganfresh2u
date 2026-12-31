import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useOverlays } from '../../components/overlays';
import { PlateDiagram } from '../../components/plates';
import { RestBar, type Rest } from '../../components/RestBar';
import { SetRow, type Shown } from '../../components/SetRow';
import { Button, IconButton, Loading, Screen, Section, T, TextButton } from '../../components/ui';
import {
  activeWorkoutId, addExerciseToWorkout, addSet, deleteWorkout, exerciseSessions, finishWorkout, getWorkout, newRecord, recordsFrom,
  removeExerciseFromWorkout, removeSet, updateSet, type Records, type Session, type Workout, type WorkoutExercise, type WorkoutSet,
} from '../../db/workouts';
import { incrementKg, planNext, type Progression } from '../../domain/training';
import { formatDuration, formatWeight, type WeightUnit } from '../../domain/units';
import { useData } from '../../lib/data';
import { askForExercise } from '../../lib/handoff';
import { dataChanged } from '../../lib/live';
import { cancelRestAlert, scheduleRestAlert } from '../../lib/restTimer';
import { describeSet, distanceUnit } from '../../lib/training';

type Past = { plan: Progression; records: Records; last: Session | undefined };

function planFor(x: WorkoutExercise, sessions: Session[], unit: WeightUnit): Past {
  return {
    plan: planNext({
      sessions: x.exercise.kind === 'time' || x.exercise.kind === 'cardio' ? [] : sessions.map((s) => s.sets), sets: x.targetSets, repMin: x.repMin, repMax: x.repMax,
      stepKg: incrementKg(x.exercise.equipment, x.exercise.muscle, unit), unit, bodyweight: x.exercise.kind === 'bodyweight', barbell: x.exercise.equipment === 'Barbell',
    }),
    records: recordsFrom(sessions), last: sessions[0],
  };
}

function advice(x: WorkoutExercise, past: Past, unit: WeightUnit): string {
  const { kind } = x.exercise;
  const last = past.last?.sets.map((s) => describeSet(s, kind, unit)).join(', ');
  if (kind === 'time') return last ? `Last time: ${last}. Hold a little longer.` : `Hold for ${x.repMin} to ${x.repMax} seconds.`;
  if (kind === 'cardio') return last ? `Last time: ${last}` : `Aim for ${x.repMin} to ${x.repMax} minutes.`;
  const w = past.plan.weightKg != null ? `${formatWeight(past.plan.weightKg, unit)} ${unit}` : '';
  switch (past.plan.action) {
    case 'start': return kind === 'bodyweight' ? `First time. Aim for ${x.repMin} to ${x.repMax} reps.` : `First time. Pick a weight you could lift ${x.repMin + 2} times, and stop at ${x.repMin}.`;
    case 'add-weight': return `You hit ${x.repMax} reps on every set. Go up to ${w}.`;
    case 'reduce': return `No progress in 3 sessions. Drop to ${w} and build back up.`;
    default: return `Last time: ${last}. Try for one more rep.`;
  }
}

export default function ActiveWorkout() {
  useKeepAwake();
  const router = useRouter();
  const { db, settings: { unit } } = useData();
  const { ask, toast } = useOverlays();
  const [workout, setWorkout] = useState<Workout | null>(null);
  const [past, setPast] = useState<Record<number, Past>>({});
  const [rest, setRest] = useState<Rest | null>(null);
  const [focused, setFocused] = useState<{ exercise: number; weightKg: number } | null>(null);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async () => {
    const id = await activeWorkoutId(db);
    const w = id == null ? null : await getWorkout(db, id);
    if (!w) { router.replace('/train'); return; }
    const entries = await Promise.all(w.exercises.map(async (x) => [x.id, planFor(x, await exerciseSessions(db, x.exercise.id, { limit: 200 }), unit)] as const));
    setPast(Object.fromEntries(entries));
    setWorkout(w);
  }, [db, unit, router]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  const finishing = useRef(false);

  if (!workout) return <Screen back title="Workout"><Loading /></Screen>;

  const change = (x: WorkoutExercise, next: WorkoutSet) => {
    setWorkout((w) => w && { ...w, exercises: w.exercises.map((e) => (e.id === x.id ? { ...e, sets: e.sets.map((s) => (s.id === next.id ? next : s)) } : e)) });
    void updateSet(db, next);
  };

  /** Grey values: what ticking an empty set records. Follows the weight already used today, then the plan. */
  const shownFor = (x: WorkoutExercise, i: number): Shown => {
    const plan = past[x.id]?.plan;
    const working = x.sets.filter((s) => !s.warmup);
    const at = working.indexOf(x.sets[i]!);
    if (at < 0) return { weightKg: null, reps: null, seconds: null, meters: null };
    const used = [...working.slice(0, at)].reverse().find((s) => s.done && s.weightKg != null);
    const slot = plan?.sets[at] ?? plan?.sets[plan.sets.length - 1];
    const before = past[x.id]?.last?.sets[at];
    return {
      weightKg: used?.weightKg ?? slot?.weightKg ?? null, reps: slot?.reps ?? x.repMin,
      seconds: x.exercise.kind === 'time' ? before?.seconds ?? x.repMin : null, meters: null,
    };
  };

  const complete = (x: WorkoutExercise, i: number, set: WorkoutSet) => {
    if (set.done) { change(x, { ...set, done: false }); return; }
    const shown = shownFor(x, i);
    const { kind } = x.exercise;
    const next: WorkoutSet = {
      ...set, done: true,
      weightKg: kind === 'weight' || kind === 'bodyweight' ? set.weightKg ?? shown.weightKg : null,
      reps: kind === 'weight' || kind === 'bodyweight' ? set.reps ?? shown.reps : null,
      seconds: kind === 'time' ? set.seconds ?? shown.seconds : kind === 'cardio' ? set.seconds : null, meters: kind === 'cardio' ? set.meters : null,
    };
    if (kind === 'weight' && (next.weightKg == null || !next.reps)) { toast('Enter the weight and reps first'); return; }
    if (kind === 'bodyweight' && !next.reps) { toast('Enter the reps first'); return; }
    if (kind === 'cardio' && !next.seconds && !next.meters) { toast('Enter the time or distance first'); return; }
    change(x, next);

    const today = recordsFrom([{ workoutId: 0, day: '', sets: x.sets.filter((s) => s.done && !s.warmup && s.id !== set.id) }]);
    const before = past[x.id]!.records;
    // A set must beat earlier sets today as well as history, or every set after a record repeats it.
    const record = next.warmup ? null : newRecord(kind, next, before) && (x.sets.some((s) => s.done && !s.warmup) ? newRecord(kind, next, today) : newRecord(kind, next, before));
    if (record) { toast(`New record: ${record.toLowerCase()}, ${describeSet(next, kind, unit)}`); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); }
    else void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const undone = workout.exercises.flatMap((e) => e.sets.map((s) => ({ e, s }))).filter(({ s }) => !s.done && s.id !== set.id);
    if (x.restSeconds > 0 && undone.length) {
      const upNext = x.sets.some((s) => !s.done && s.id !== set.id) ? x.exercise.name : undone[0]!.e.exercise.name;
      setRest({ endsAt: Date.now() + x.restSeconds * 1000, total: x.restSeconds, next: upNext });
      void scheduleRestAlert(x.restSeconds, `Next: ${upNext}`);
    } else stopRest();
  };
  const stopRest = () => { setRest(null); void cancelRestAlert(); };
  const extendRest = (seconds: number) => {
    if (!rest) return;
    const endsAt = Math.max(Date.now(), rest.endsAt) + seconds * 1000;
    const left = (endsAt - Date.now()) / 1000;
    if (left <= 0) { stopRest(); return; }
    setRest({ ...rest, endsAt, total: Math.max(rest.total, left) });
    void scheduleRestAlert(left, `Next: ${rest.next}`);
  };

  const addAnother = () => {
    askForExercise((e) => { void addExerciseToWorkout(db, workout.id, e).then(load); });
    router.push('/pick-exercise');
  };
  const setMenu = (x: WorkoutExercise, s: WorkoutSet) => ask({
    title: 'Set options', actions: [
      { label: s.warmup ? 'Count as a working set' : 'Mark as warm-up', icon: 'fire', run: () => change(x, { ...s, warmup: !s.warmup }) },
      { label: 'Delete set', icon: 'trash-can-outline', danger: true, run: () => { void removeSet(db, s.id).then(load); } },
    ],
  });
  const exerciseMenu = (x: WorkoutExercise) => ask({
    title: x.exercise.name, actions: [
      { label: 'History and goal', icon: 'chart-line', run: () => router.push({ pathname: '/exercise/[id]', params: { id: x.exercise.id } }) },
      { label: 'Remove from this workout', icon: 'trash-can-outline', danger: true, run: () => { void removeExerciseFromWorkout(db, x.id).then(load); } },
    ],
  });

  const all = workout.exercises.flatMap((x) => x.sets);
  const done = all.filter((s) => s.done).length;
  const finish = async () => {
    if (finishing.current) return;
    finishing.current = true;
    void cancelRestAlert();
    const kept = await finishWorkout(db, workout.id);
    dataChanged();
    if (kept) router.replace({ pathname: '/workout/[id]', params: { id: workout.id, finished: '1' } });
    else router.back();
  };
  const discard = { label: 'Discard workout', danger: true, run: () => { void cancelRestAlert(); void deleteWorkout(db, workout.id).then(() => { dataChanged(); router.back(); }); } };
  const askFinish = () => {
    if (!done) ask({ title: 'No sets done yet', message: 'Tick off a set to keep this workout, or discard it.', actions: [discard] });
    else if (done < all.length) ask({ title: `Finish with ${all.length - done} ${all.length - done === 1 ? 'set' : 'sets'} left?`, message: 'Only the sets you ticked off are saved.', actions: [{ label: 'Finish workout', run: () => void finish() }] });
    else void finish();
  };

  return (
    <Screen back title={workout.name} footer={rest ? <RestBar rest={rest} onAdd={extendRest} onSkip={stopRest} /> : <Button label="Finish workout" kind={done === all.length && done > 0 ? 'primary' : 'secondary'} onPress={askFinish} />}
      right={<IconButton icon="dots-vertical" label="Workout options" onPress={() => ask({ title: workout.name, actions: [{ label: 'Finish workout', run: askFinishSoon }, discard] })} />}>
      <T tone="soft" tabular>{formatDuration((now - workout.startedAt) / 1000)}, {done} of {all.length} sets done</T>
      {workout.exercises.map((x) => {
        const { kind } = x.exercise;
        const p = past[x.id];
        const firstOpen = x.sets.findIndex((s) => !s.done && !s.warmup);
        const barWeight = focused?.exercise === x.id ? focused.weightKg : firstOpen >= 0 ? x.sets[firstOpen]!.weightKg ?? shownFor(x, firstOpen).weightKg : null;
        const heads = kind === 'cardio' ? ['Min', distanceUnit(unit)] : kind === 'time' ? ['Seconds'] : [kind === 'bodyweight' ? `+${unit}` : unit, 'Reps'];
        let n = 0;
        return (
          <Section key={x.id} style={{ marginTop: 24 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52 }}>
              <T v="heading" accessibilityRole="header" style={{ flex: 1 }}>{x.exercise.name}</T>
              <IconButton icon="dots-vertical" label={`${x.exercise.name} options`} onPress={() => exerciseMenu(x)} style={{ marginRight: -12 }} />
            </View>
            {p ? <T v="small" tone={p.plan.action === 'add-weight' ? 'good' : 'soft'} style={{ marginBottom: 8 }}>{advice(x, p, unit)}</T> : null}
            {x.exercise.equipment === 'Barbell' && barWeight ? <PlateDiagram weightKg={barWeight} unit={unit} /> : null}
            <View style={{ flexDirection: 'row', gap: 8, paddingTop: 4 }}>
              <T v="small" tone="soft" style={{ width: 44, textAlign: 'center' }}>Set</T>
              {heads.map((h) => <T key={h} v="small" tone="soft" style={{ flex: 1, textAlign: 'center' }}>{h}</T>)}
              <T v="small" tone="soft" style={{ width: 56, textAlign: 'center' }}>Done</T>
            </View>
            {x.sets.map((s, i) => {
              if (!s.warmup) n++;
              return (
                <SetRow key={s.id} set={s} name={s.warmup ? 'W' : String(n)} kind={kind} unit={unit} shown={shownFor(x, i)} exercise={x.exercise.name}
                  onChange={(next) => change(x, next)} onDone={(latest) => complete(x, i, latest)} onMenu={() => setMenu(x, s)}
                  onWeightFocus={(kg) => setFocused(kg == null ? null : { exercise: x.id, weightKg: kg })} />
              );
            })}
            <TextButton label="Add set" onPress={() => { void addSet(db, x.id).then(load); }} />
          </Section>
        );
      })}
      {!workout.exercises.length ? <T tone="soft" style={{ paddingVertical: 24 }}>Add your first exercise to begin.</T> : null}
      <Button kind="secondary" icon="plus" label="Add exercise" onPress={addAnother} style={{ marginTop: 20 }} />
    </Screen>
  );

  /** One sheet closes before the next opens. */
  function askFinishSoon() { setTimeout(askFinish, 250); }
}
