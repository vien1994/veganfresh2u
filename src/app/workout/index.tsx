import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Sheet, useOverlays } from '../../components/overlays';
import { PlateDiagram } from '../../components/plates';
import { RestBar, type Rest } from '../../components/RestBar';
import { SetEntry, useSetDraft } from '../../components/SetEntry';
import { TargetSteppers } from '../../components/TargetSteppers';
import { Button, Card, Icon, IconButton, Loading, Screen, T } from '../../components/ui';
import {
  activeWorkoutId, addToWorkout, deleteWorkout, exerciseSessions, finishWorkout, getWorkout, logSet, newRecord, recordsFrom, removeExerciseFromWorkout,
  removeSet, reorderExercises, setTargets, swapExercise, updateSet, type Records, type Session, type Targets, type Workout, type WorkoutExercise, type WorkoutSet,
} from '../../db/workouts';
import { incrementKg, planNext, type Progression, type SetValues } from '../../domain/training';
import { formatDuration, formatWeight, type WeightUnit } from '../../domain/units';
import { useData } from '../../lib/data';
import { askForExercises } from '../../lib/handoff';
import { dataChanged } from '../../lib/live';
import { cancelRestAlert, scheduleRestAlert } from '../../lib/restTimer';
import { describeBest, describeSet, slotSummary } from '../../lib/training';
import { useTheme } from '../../theme';

type Past = { plan: Progression; records: Records; last: Session | undefined };

function planFor(x: WorkoutExercise, sessions: Session[], unit: WeightUnit): Past {
  const { kind, equipment, muscle } = x.exercise;
  return {
    plan: planNext({
      sessions: kind === 'time' || kind === 'cardio' ? [] : sessions.map((s) => s.sets), sets: x.targetSets, repMin: x.repMin, repMax: x.repMax,
      stepKg: incrementKg(equipment, muscle, unit), unit, bodyweight: kind === 'bodyweight', barbell: equipment === 'Barbell',
    }),
    records: recordsFrom(sessions), last: sessions[0],
  };
}

function advice(x: WorkoutExercise, past: Past, unit: WeightUnit): string {
  const { kind } = x.exercise;
  const last = past.last?.sets.map((s) => describeSet(s, kind, unit)).join(', ');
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

const working = (x: WorkoutExercise) => x.sets.filter((s) => s.done && !s.warmup);
const isComplete = (x: WorkoutExercise) => x.sets.length > 0 && x.sets.every((s) => s.done);

/** Starting numbers for the next set: the weight already used today, then the plan, then a warm-up's. */
function nextSet(x: WorkoutExercise, past: Past | undefined): SetValues {
  const done = working(x);
  const used = done[done.length - 1];
  const warmup = x.sets.filter((s) => s.done && s.warmup).pop();
  const slot = past?.plan.sets[done.length] ?? past?.plan.sets[past.plan.sets.length - 1];
  const before = past?.last?.sets[done.length] ?? past?.last?.sets[past.last.sets.length - 1];
  const { kind } = x.exercise;
  return {
    weightKg: used?.weightKg ?? slot?.weightKg ?? warmup?.weightKg ?? null, reps: slot?.reps ?? x.repMin,
    seconds: kind === 'time' ? used?.seconds ?? before?.seconds ?? x.repMin : kind === 'cardio' ? before?.seconds ?? x.repMin * 60 : null, meters: null,
  };
}

export default function ActiveWorkout() {
  useKeepAwake();
  const router = useRouter();
  const { db, settings: { unit } } = useData();
  const { ask, toast } = useOverlays();
  const [workout, setWorkout] = useState<Workout | null>(null);
  const [past, setPast] = useState<Record<number, Past>>({});
  const [openId, setOpenId] = useState<number | null>(null);
  const [rest, setRest] = useState<Rest | null>(null);
  const [now, setNow] = useState(Date.now());
  const [editing, setEditing] = useState<{ x: WorkoutExercise; set: WorkoutSet } | null>(null);
  const [tuning, setTuning] = useState<{ x: WorkoutExercise; value: Targets } | null>(null);
  const busy = useRef(false);

  const load = useCallback(async () => {
    const id = await activeWorkoutId(db);
    const w = id == null ? null : await getWorkout(db, id);
    if (!w) { router.replace('/train'); return null; }
    const entries = await Promise.all(w.exercises.map(async (x) => [x.id, planFor(x, await exerciseSessions(db, x.exercise.id, { limit: 200 }), unit)] as const));
    setPast(Object.fromEntries(entries));
    setWorkout(w);
    // Keep the open exercise while it exists. Otherwise open the first unfinished one.
    setOpenId((o) => (o != null && w.exercises.some((x) => x.id === o) ? o : w.exercises.find((x) => !isComplete(x))?.id ?? null));
    return w;
  }, [db, unit, router]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);

  if (!workout) return <Screen back title="Workout"><Loading /></Screen>;
  const { exercises } = workout;
  const all = exercises.flatMap((x) => x.sets);
  const doneCount = all.filter((s) => s.done).length;
  const finished = doneCount > 0 && doneCount === all.length;

  const stopRest = () => { setRest(null); void cancelRestAlert(); };
  const startRest = (seconds: number, next: string) => {
    setRest({ endsAt: Date.now() + seconds * 1000, next });
    void scheduleRestAlert(seconds, `Next: ${next}`);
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
      const here = w?.exercises.find((e) => e.id === x.id);
      const at = w?.exercises.findIndex((e) => e.id === x.id) ?? 0;
      const next = here && !isComplete(here) ? here : [...(w?.exercises.slice(at + 1) ?? []), ...(w?.exercises.slice(0, at) ?? [])].find((e) => !isComplete(e));
      if (next && next.id !== x.id) setOpenId(next.id);
      if (next && x.restSeconds > 0) startRest(x.restSeconds, next.id === x.id ? name : next.exercise.name); else stopRest();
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
        { label: 'Sets, reps and rest', icon: 'tune-variant', run: () => setTuning({ x, value: { sets: x.targetSets, repMin: x.repMin, repMax: x.repMax, restSeconds: x.restSeconds } }) },
        { label: 'History and goal', icon: 'chart-line', run: () => router.push({ pathname: '/exercise/[id]', params: { id: x.exercise.id } }) },
        { label: 'Remove', icon: 'trash-can-outline', danger: true, run: () => { void removeExerciseFromWorkout(db, x.id).then(load); } },
      ],
    });
  };

  const finish = async () => {
    if (busy.current) return;
    busy.current = true;
    void cancelRestAlert();
    const kept = await finishWorkout(db, workout.id);
    dataChanged();
    if (kept) router.replace({ pathname: '/workout/[id]', params: { id: workout.id, finished: '1' } });
    else router.back();
  };
  const askFinish = () => {
    const left = all.length - doneCount;
    const discard = { label: 'Discard workout', danger: true, run: () => { void cancelRestAlert(); void deleteWorkout(db, workout.id).then(() => { dataChanged(); router.back(); }); } };
    if (!doneCount) ask({ title: 'Nothing logged yet', message: 'Log a set to keep this workout, or discard it.', actions: [discard] });
    else if (left) ask({ title: 'Finish this workout?', message: `${left} planned ${left === 1 ? 'set is' : 'sets are'} not logged and will be left out.`, actions: [{ label: 'Finish workout', run: () => void finish() }, discard] });
    else void finish();
  };

  return (
    <Screen back title={workout.name} subtitle={formatDuration((now - workout.startedAt) / 1000)}
      right={<Button kind="secondary" label="Finish" onPress={askFinish} style={{ minHeight: 48 }} />}
      footer={rest ? <RestBar rest={rest} onAdd={(s) => startRest(Math.max(0, (rest.endsAt - Date.now()) / 1000) + s, rest.next)} onSkip={stopRest} /> : finished ? <Button label="Finish workout" onPress={() => void finish()} /> : undefined}>
      {exercises.map((x) => (x.id === openId && past[x.id]
        ? <OpenExercise key={`${x.id}:${x.sets.filter((s) => s.done).length}:${x.targetSets}:${x.repMin}:${unit}`} x={x} past={past[x.id]!} unit={unit} onLog={(v, warmup) => void log(x, v, warmup)} onProblem={toast} onMenu={() => menu(x)} onEdit={(set) => setEditing({ x, set })} />
        : <ClosedExercise key={x.id} x={x} past={past[x.id]} unit={unit} onOpen={() => setOpenId(x.id)} onMenu={() => menu(x)} />))}
      {!exercises.length ? <T tone="soft" style={{ textAlign: 'center', paddingVertical: 28 }}>Add the first thing you feel like training.</T> : null}
      <AddButton onPress={add} />
      {editing ? <EditSet key={editing.set.id} x={editing.x} set={editing.set} unit={unit} onClose={() => setEditing(null)}
        onSave={(s) => { setEditing(null); void updateSet(db, s).then(load); }} onDelete={() => { setEditing(null); void removeSet(db, editing.set.id).then(load); }} /> : null}
      <Sheet open={tuning != null} onClose={() => setTuning(null)} title={tuning?.x.exercise.name ?? ''}>
        {tuning ? <TargetSteppers kind={tuning.x.exercise.kind} value={tuning.value} onChange={(value) => setTuning({ ...tuning, value })} /> : null}
        <Button label="Save" onPress={() => { const { x, value } = tuning!; setTuning(null); void setTargets(db, x.id, value).then(load); }} />
      </Sheet>
    </Screen>
  );
}

function AddButton({ onPress }: { onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ marginTop: 12, minHeight: 54, borderRadius: 27, borderWidth: 2, borderStyle: 'dashed', borderColor: t.soft, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: pressed ? 0.6 : 1 })}>
      <Icon name="plus" size={22} /><T v="strong">Add any exercise</T>
    </Pressable>
  );
}

function OpenExercise({ x, past, unit, onLog, onProblem, onMenu, onEdit }: {
  x: WorkoutExercise; past: Past; unit: WeightUnit; onLog: (v: SetValues, warmup: boolean) => void; onProblem: (text: string) => void; onMenu: () => void; onEdit: (s: WorkoutSet) => void;
}) {
  const t = useTheme();
  const { kind, name, equipment } = x.exercise;
  const entry = useSetDraft(nextSet(x, past), kind, unit);
  const [warmup, setWarmup] = useState(false);
  const done = x.sets.filter((s) => s.done);
  const number = working(x).length + 1;
  const log = () => (entry.problem ? onProblem(entry.problem) : onLog(entry.values, warmup));
  return (
    <Card style={{ gap: 14, paddingHorizontal: 16 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1, paddingLeft: 4 }}>
          <T v="heading" accessibilityRole="header" style={{ fontSize: 21, lineHeight: 27 }}>{name}</T>
          <T v="small" tone={past.plan.action === 'add-weight' ? 'good' : 'soft'}>{advice(x, past, unit)}</T>
        </View>
        <IconButton round icon="dots-vertical" label={`${name}: swap, move, change or remove`} onPress={onMenu} />
      </View>
      {done.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {done.map((s) => (
            <Pressable key={s.id} accessibilityRole="button" accessibilityLabel={`${s.warmup ? 'Warm-up' : 'Set'} ${describeSet(s, kind, unit)}. Edit`} hitSlop={5} onPress={() => onEdit(s)}
              style={({ pressed }) => ({ minHeight: 38, borderRadius: 19, paddingLeft: 10, paddingRight: 13, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: s.warmup ? t.well : t.goodWell, opacity: pressed ? 0.6 : 1 })}>
              <Icon name={s.warmup ? 'fire' : 'check'} size={17} color={s.warmup ? t.soft : t.good} />
              <T v="smallStrong" tone={s.warmup ? 'soft' : 'ink'}>{describeSet(s, kind, unit)}</T>
            </Pressable>
          ))}
        </View>
      ) : null}
      <SetEntry entry={entry} kind={kind} unit={unit} />
      {equipment === 'Barbell' && entry.values.weightKg ? <PlateDiagram weightKg={entry.values.weightKg} unit={unit} /> : null}
      <Button label={warmup ? 'Log warm-up' : kind === 'cardio' ? 'Log it' : number > x.targetSets ? `Log extra set ${number}` : `Log set ${number} of ${x.targetSets}`} onPress={log} />
      {kind === 'weight' ? (
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: warmup }} onPress={() => setWarmup(!warmup)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, marginVertical: -6 }}>
          <Icon name={warmup ? 'checkbox-marked' : 'checkbox-blank-outline'} size={22} color={warmup ? t.accentInk : t.soft} /><T v="small" tone="soft">This one is a warm-up</T>
        </Pressable>
      ) : null}
    </Card>
  );
}

function ClosedExercise({ x, past, unit, onOpen, onMenu }: { x: WorkoutExercise; past: Past | undefined; unit: WeightUnit; onOpen: () => void; onMenu: () => void }) {
  const t = useTheme();
  const { kind, name } = x.exercise;
  const done = working(x);
  const complete = isComplete(x);
  const goal = past?.plan.weightKg != null ? `, around ${formatWeight(past.plan.weightKg, unit)} ${unit}` : '';
  const detail = complete ? `${done.length} ${done.length === 1 ? 'set' : 'sets'}, best ${describeBest(done, kind, unit)}`
    : done.length ? `${done.length} of ${x.targetSets} sets done` : `${slotSummary({ sets: x.targetSets, repMin: x.repMin, repMax: x.repMax, kind })}${goal}`;
  return (
    <Card style={{ borderRadius: 22, paddingVertical: 4, paddingRight: 6, flexDirection: 'row', alignItems: 'center' }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${detail}. Open`} onPress={onOpen} style={({ pressed }) => ({ flex: 1, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, opacity: pressed ? 0.6 : 1 })}>
        {complete ? <Icon name="check-circle" color={t.good} /> : null}
        <View style={{ flex: 1, paddingVertical: 8 }}><T v="strong">{name}</T><T v="small" tone="soft">{detail}</T></View>
      </Pressable>
      <IconButton icon="dots-vertical" color={t.soft} label={`${name}: swap, move, change or remove`} onPress={onMenu} />
    </Card>
  );
}

function EditSet({ x, set, unit, onSave, onDelete, onClose }: { x: WorkoutExercise; set: WorkoutSet; unit: WeightUnit; onSave: (s: WorkoutSet) => void; onDelete: () => void; onClose: () => void }) {
  const entry = useSetDraft(set, x.exercise.kind, unit);
  return (
    <Sheet open onClose={onClose} title={set.warmup ? 'Edit warm-up' : 'Edit set'}>
      <SetEntry entry={entry} kind={x.exercise.kind} unit={unit} />
      {entry.problem ? <T v="small" tone="bad">{entry.problem}</T> : null}
      <Button label="Save" disabled={entry.problem != null} onPress={() => onSave({ ...set, ...entry.values })} />
      <Button kind="secondary" label={set.warmup ? 'Count as a working set' : 'Mark as warm-up'} onPress={() => onSave({ ...set, warmup: !set.warmup })} />
      <Button kind="danger" label="Delete set" onPress={onDelete} />
    </Sheet>
  );
}
