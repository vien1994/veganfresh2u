import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { LogStyleSheet, Pill, styleOf } from '../../components/LogStyle';
import { Sheet, useOverlays } from '../../components/overlays';
import { RestBar } from '../../components/RestBar';
import { Stepper } from '../../components/Stepper';
import { TargetSteppers } from '../../components/TargetSteppers';
import { Button, IconButton, Loading, Screen, T } from '../../components/ui';
import { AddButton, ClosedExercise, EditSet } from '../../components/workout/parts';
import { QuickExercise } from '../../components/workout/QuickExercise';
import { TargetExercise } from '../../components/workout/TargetExercise';
import { TimedExercise } from '../../components/workout/TimedExercise';
import { loadClock, saveClock, type Clock, type LogStyle } from '../../db/settings';
import {
  activeWorkoutId, addToWorkout, deleteWorkout, exerciseSessions, finishWorkout, getWorkout, logSet, newRecord, recordsFrom, removeExerciseFromWorkout,
  removeSet, reorderExercises, setTargets, setWorkoutDay, swapExercise, updateSet, type Targets, type Workout, type WorkoutExercise, type WorkoutSet,
} from '../../db/workouts';
import { addDays, longDate, relativeDay, today } from '../../domain/dates';
import type { SetValues } from '../../domain/training';
import { formatDuration, formatWeight, type WeightUnit } from '../../domain/units';
import { useData } from '../../lib/data';
import { askForExercises } from '../../lib/handoff';
import { dataChanged } from '../../lib/live';
import { cancelRestAlert, scheduleRestAlert } from '../../lib/restTimer';
import { describeBest, describeSet, slotSummary } from '../../lib/training';
import { isComplete, lastLine, planFor, working, type Past } from '../../lib/workoutPlan';

/** Past this, "elapsed" is a workout somebody forgot to finish or is filling in later, not a session length. */
const LONGEST_SESSION = 12 * 3_600_000;

export default function ActiveWorkout() {
  useKeepAwake();
  const router = useRouter();
  const { db, settings: { unit, logStyle }, update } = useData();
  // Until they choose, show the one that assumes nothing.
  const style = logStyle ?? 'log';
  const { ask, toast } = useOverlays();
  const [workout, setWorkout] = useState<Workout | null>(null);
  const [past, setPast] = useState<Record<number, Past>>({});
  const [openId, setOpenId] = useState<number | null>(null);
  const [clock, setClock] = useState<Clock | null>(null);
  const [choosing, setChoosing] = useState(logStyle == null);
  const [dayDraft, setDayDraft] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [editing, setEditing] = useState<{ x: WorkoutExercise; set: WorkoutSet } | null>(null);
  const [tuning, setTuning] = useState<{ x: WorkoutExercise; value: Targets } | null>(null);
  const busy = useRef(false);
  const latest = useRef<Clock | null>(null);

  const load = useCallback(async () => {
    const id = await activeWorkoutId(db);
    const w = id == null ? null : await getWorkout(db, id);
    if (!w) { router.replace('/train'); return null; }
    const entries = await Promise.all(w.exercises.map(async (x) => [x.id, planFor(x, await exerciseSessions(db, x.exercise.id, { limit: 200, before: w.startedAt }), unit)] as const));
    setPast(Object.fromEntries(entries));
    setWorkout(w);
    // Keep the open exercise while it exists. Otherwise carry on with the plan, or with whatever was logged last.
    const resume = style === 'targets' ? w.exercises.find((x) => !isComplete(x)) : [...w.exercises].reverse().find((x) => x.sets.some((s) => s.done)) ?? w.exercises[0];
    setOpenId((o) => (o != null && w.exercises.some((x) => x.id === o) ? o : resume?.id ?? null));
    return w;
  }, [db, unit, router, style]);
  useEffect(() => { void load(); }, [load]);
  const id = workout?.id;
  useEffect(() => {
    if (id == null) return;
    // A rest that ended while the screen was closed is over. A set being timed is still running.
    void loadClock(db, id).then((c) => {
      latest.current = { ...c, rest: c.rest && c.rest.endsAt > Date.now() ? c.rest : null };
      setClock(latest.current);
    });
  }, [db, id]);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);

  if (!workout || !clock) return <Screen back title="Workout"><Loading /></Screen>;
  const { exercises } = workout;
  const all = exercises.flatMap((x) => x.sets);
  const doneCount = all.filter((s) => s.done).length;
  // Only a plan can be finished. Without one, you decide when you are done.
  const finished = style === 'targets' && doneCount > 0 && doneCount === all.length;
  const elapsed = now - workout.startedAt;
  const timed = style !== 'log' && elapsed < LONGEST_SESSION;
  const rest = style === 'log' ? null : clock.rest;
  const timing = style === 'timer' && exercises.some((x) => x.id === clock.set?.exercise) ? clock.set : null;
  const running = timing != null && timing.stoppedAt == null;
  const currentId = timing?.exercise ?? openId;

  const setTimers = (patch: Partial<Clock>) => {
    // From the ref, because some callers waited on the database and hold an older render's value.
    const next = { ...(latest.current ?? clock), ...patch };
    latest.current = next;
    setClock(next);
    void saveClock(db, next);
  };
  const stopRest = () => { setTimers({ rest: null }); void cancelRestAlert(); };
  const restFor = (seconds: number, next: string) => {
    if (seconds <= 0) { void cancelRestAlert(); return null; }
    void scheduleRestAlert(seconds, `Next: ${next}`);
    return { endsAt: Date.now() + seconds * 1000, next };
  };

  const startSet = (x: WorkoutExercise, s: { warmup: boolean; weightKg: number | null }) => {
    void cancelRestAlert();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setOpenId(x.id);
    setTimers({ rest: null, set: { exercise: x.id, startedAt: Date.now(), stoppedAt: null, ...s } });
  };
  const stopSet = () => {
    const x = exercises.find((e) => e.id === timing?.exercise);
    if (!timing || !x) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    // Rest counts from the last rep, not from when the reps get typed in.
    setTimers({ set: { ...timing, stoppedAt: Date.now() }, rest: restFor(x.restSeconds, x.exercise.name) });
  };
  const changeStyle = (next: LogStyle) => {
    setChoosing(false);
    if (next === style && logStyle != null) return;
    void cancelRestAlert();
    setTimers({ set: null, rest: null });
    void update({ logStyle: next });
  };

  const log = async (x: WorkoutExercise, values: SetValues, warmup: boolean) => {
    // A double tap must not log two sets.
    if (busy.current) return;
    busy.current = true;
    try {
      await logSet(db, x.id, { ...values, warmup });
      const { kind, name } = x.exercise;
      const before = past[x.id]!.records;
      const earlier = working(x);
      // A set must beat earlier sets today as well as history, or every set after a record repeats it.
      const record = warmup ? null : newRecord(kind, values, before) && (!earlier.length || newRecord(kind, values, recordsFrom([{ workoutId: 0, day: '', sets: earlier }])));
      if (record) { toast(`New record: ${newRecord(kind, values, before)!.toLowerCase()}, ${describeSet(values, kind, unit)}`); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); }
      else void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      const w = await load();
      if (style === 'timer') setTimers({ set: null });
      if (style !== 'targets') return;
      const here = w?.exercises.find((e) => e.id === x.id);
      const at = w?.exercises.findIndex((e) => e.id === x.id) ?? 0;
      const next = here && !isComplete(here) ? here : [...(w?.exercises.slice(at + 1) ?? []), ...(w?.exercises.slice(0, at) ?? [])].find((e) => !isComplete(e));
      if (next && next.id !== x.id) setOpenId(next.id);
      if (next) setTimers({ rest: restFor(x.restSeconds, next.id === x.id ? name : next.exercise.name) }); else stopRest();
    } finally { busy.current = false; }
  };

  const add = () => {
    askForExercises((list) => { void addToWorkout(db, workout.id, list).then(load).then((w) => { const first = w?.exercises[w.exercises.length - list.length]; if (first && (finished || !exercises.length)) setOpenId(first.id); }); });
    router.push('/pick-exercise');
  };
  const swap = (x: WorkoutExercise) => {
    const at = exercises.indexOf(x);
    askForExercises(([e]) => {
      if (!e) return;
      const into = at + (x.sets.some((s) => s.done) ? 1 : 0);
      void swapExercise(db, x.id, e).then(load).then((w) => setOpenId(w?.exercises[into]?.id ?? null));
    });
    router.push({ pathname: '/pick-exercise', params: { single: '1', title: `Swap ${x.exercise.name}` } });
  };
  const move = (x: WorkoutExercise, by: 1 | -1) => {
    const ids = exercises.map((e) => e.id);
    const i = ids.indexOf(x.id);
    ids.splice(i, 1);
    ids.splice(i + by, 0, x.id);
    void reorderExercises(db, ids).then(load);
  };
  const menu = (x: WorkoutExercise) => {
    const i = exercises.indexOf(x);
    ask({
      title: x.exercise.name, actions: [
        { label: 'Swap for another exercise', icon: 'swap-horizontal', run: () => swap(x) },
        ...(i > 0 ? [{ label: 'Move up', icon: 'arrow-up' as const, run: () => move(x, -1) }] : []),
        ...(i < exercises.length - 1 ? [{ label: 'Move down', icon: 'arrow-down' as const, run: () => move(x, 1) }] : []),
        ...(style === 'log' ? [] : [{ label: style === 'timer' ? 'Rest time' : 'Sets, reps and rest', icon: 'tune-variant' as const, run: () => setTuning({ x, value: { sets: x.targetSets, repMin: x.repMin, repMax: x.repMax, restSeconds: x.restSeconds } }) }]),
        { label: 'History and goal', icon: 'chart-line', run: () => router.push({ pathname: '/exercise/[id]', params: { id: x.exercise.id } }) },
        { label: 'Remove', icon: 'trash-can-outline', danger: true, run: () => { void removeExerciseFromWorkout(db, x.id).then(load); } },
      ],
    });
  };

  const finish = async () => {
    if (busy.current) return;
    busy.current = true;
    void cancelRestAlert();
    await saveClock(db, { workoutId: workout.id, set: null, rest: null });
    const kept = await finishWorkout(db, workout.id, Date.now(), timed);
    dataChanged();
    if (kept) router.replace({ pathname: '/workout/[id]', params: { id: workout.id, finished: '1' } });
    else router.back();
  };
  const askFinish = () => {
    const left = all.length - doneCount;
    const discard = { label: 'Discard workout', danger: true, run: () => { void cancelRestAlert(); void saveClock(db, { workoutId: workout.id, set: null, rest: null }).then(() => deleteWorkout(db, workout.id)).then(() => { dataChanged(); router.back(); }); } };
    if (!doneCount) ask({ title: 'Nothing logged yet', message: 'Log a set to keep this workout, or discard it.', actions: [discard] });
    else if (style !== 'targets') ask({ title: 'Finish this workout?', message: `${doneCount} ${doneCount === 1 ? 'set' : 'sets'} logged.`, actions: [{ label: 'Finish workout', run: () => void finish() }, discard] });
    else if (left) ask({ title: 'Finish this workout?', message: `${left} planned ${left === 1 ? 'set is' : 'sets are'} not logged and will be left out.`, actions: [{ label: 'Finish workout', run: () => void finish() }, discard] });
    else void finish();
  };

  const open = (x: WorkoutExercise) => {
    if (timing) toast(running ? 'Finish the set you are timing first' : 'Enter the reps for your last set first');
    else setOpenId(x.id);
  };
  const common = (x: WorkoutExercise) => ({
    x, past: past[x.id]!, unit, onProblem: toast, onMenu: () => menu(x), onEdit: (set: WorkoutSet) => setEditing({ x, set }),
    onLog: (v: SetValues, warmup: boolean) => void log(x, v, warmup),
  });
  const card = (x: WorkoutExercise) => {
    if (!past[x.id]) return null;
    if (style === 'log') return <QuickExercise key={`${x.id}:${unit}`} {...common(x)} />;
    if (x.id !== currentId) return <ClosedExercise key={x.id} x={x} complete={style === 'targets' && isComplete(x)} detail={closedDetail(x, past[x.id], unit, style)} onOpen={() => open(x)} onMenu={() => menu(x)} />;
    // A new key after every set, so the card starts from fresh numbers.
    const key = `${x.id}:${x.sets.filter((s) => s.done).length}:${x.targetSets}:${x.repMin}:${unit}`;
    return style === 'timer'
      ? <TimedExercise key={key} {...common(x)} clock={timing} onStart={(s) => startSet(x, s)} onDiscard={() => { void cancelRestAlert(); setTimers({ set: null, rest: null }); }} />
      : <TargetExercise key={key} {...common(x)} />;
  };

  const shown = styleOf(style)!;
  return (
    <Screen back title={workout.name} subtitle={timed ? formatDuration(elapsed / 1000) : undefined}
      right={<Button kind="secondary" label="Finish" onPress={askFinish} style={{ minHeight: 48 }} />}
      footer={running ? <Button label="Done" icon="stop" onPress={stopSet} style={{ minHeight: 76, borderRadius: 38 }} />
        : rest ? <RestBar rest={rest} onAdd={(s) => setTimers({ rest: restFor(Math.max(0, (rest.endsAt - Date.now()) / 1000) + s, rest.next) })} onSkip={stopRest} />
        : finished ? <Button label="Finish workout" onPress={() => void finish()} /> : undefined}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Pill icon={shown.icon} label={shown.label} hint="How you log" onPress={() => setChoosing(true)} />
        {style === 'log' ? <Pill icon="calendar-blank-outline" label={relativeDay(workout.day)} hint="Day" onPress={() => setDayDraft(workout.day)} /> : null}
      </View>
      {exercises.map(card)}
      {!exercises.length ? <T tone="soft" style={{ textAlign: 'center', paddingVertical: 28 }}>{style === 'log' ? 'Add the first thing you trained.' : 'Add the first thing you feel like training.'}</T> : null}
      <AddButton onPress={add} />
      {editing ? <EditSet key={editing.set.id} x={editing.x} set={editing.set} unit={unit} onClose={() => setEditing(null)}
        onSave={(s) => { setEditing(null); void updateSet(db, s).then(load); }} onDelete={() => { setEditing(null); void removeSet(db, editing.set.id).then(load); }} /> : null}
      <Sheet open={tuning != null} onClose={() => setTuning(null)} title={tuning?.x.exercise.name ?? ''}>
        {tuning && style === 'timer' ? <Stepper label="Rest" value={tuning.value.restSeconds} min={0} max={600} step={15} format={formatDuration} onChange={(restSeconds) => setTuning({ ...tuning, value: { ...tuning.value, restSeconds } })} />
          : tuning ? <TargetSteppers kind={tuning.x.exercise.kind} value={tuning.value} onChange={(value) => setTuning({ ...tuning, value })} /> : null}
        <Button label="Save" onPress={() => { const { x, value } = tuning!; setTuning(null); void setTargets(db, x.id, value).then(load); }} />
      </Sheet>
      <Sheet open={dayDraft != null} onClose={() => setDayDraft(null)} title="When was this?">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <IconButton round icon="chevron-left" size={28} label="Previous day" onPress={() => setDayDraft((d) => d && addDays(d, -1))} />
          <T v="strong" style={{ flex: 1, textAlign: 'center' }} accessibilityLiveRegion="polite">{dayDraft ? (dayDraft >= addDays(today(), -1) ? relativeDay(dayDraft) : longDate(dayDraft)) : ''}</T>
          <IconButton round icon="chevron-right" size={28} label="Next day" disabled={dayDraft == null || dayDraft >= today()} onPress={() => setDayDraft((d) => d && addDays(d, 1))} />
        </View>
        <Button label="Save" onPress={() => { const d = dayDraft!; setDayDraft(null); void setWorkoutDay(db, workout.id, d).then(load); }} />
      </Sheet>
      <LogStyleSheet open={choosing} onClose={() => changeStyle(style)} value={logStyle} onPick={changeStyle} />
    </Screen>
  );
}

function closedDetail(x: WorkoutExercise, past: Past | undefined, unit: WeightUnit, style: LogStyle): string {
  const { kind } = x.exercise;
  const done = working(x);
  const summary = `${done.length} ${done.length === 1 ? 'set' : 'sets'}, best ${describeBest(done, kind, unit)}`;
  if (style !== 'targets') return done.length ? summary : lastLine(x, past, unit);
  if (isComplete(x)) return summary;
  if (done.length) return `${done.length} of ${x.targetSets} sets done`;
  const goal = past?.plan.weightKg != null ? `, around ${formatWeight(past.plan.weightKg, unit)} ${unit}` : '';
  return `${slotSummary({ sets: x.targetSets, repMin: x.repMin, repMax: x.repMax, kind })}${goal}`;
}
