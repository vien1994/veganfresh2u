import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { LineChart, type LinePoint } from '../../components/charts';
import { Sheet } from '../../components/overlays';
import { Button, Field, Loading, Row, Screen, Section, T } from '../../components/ui';
import { exerciseSessions, getExercise, goalProgress, recordsFrom, setExerciseGoal, type Session } from '../../db/workouts';
import { daysBetween, longDate, shortDate } from '../../domain/dates';
import { best1Rm, type ExerciseKind } from '../../domain/training';
import { formatDuration, formatWeight, fromKg, parseNumber, toKg, type WeightUnit } from '../../domain/units';
import { useData } from '../../lib/data';
import { dataChanged, useLive } from '../../lib/live';
import { describeExercise, describeSet, distanceUnit, formatDistance } from '../../lib/training';
import { useTheme } from '../../theme';

/** The one number that shows progress for this kind of exercise. */
function measure(kind: ExerciseKind, s: Session, loaded: boolean, unit: WeightUnit): number | null {
  const max = (xs: (number | null)[]) => Math.max(0, ...xs.map((x) => x ?? 0)) || null;
  if (kind === 'cardio') { const m = max(s.sets.map((x) => x.meters)); return m ? +formatDistance(m, unit) : (max(s.sets.map((x) => x.seconds)) ?? 0) / 60 || null; }
  if (kind === 'time') return max(s.sets.map((x) => x.seconds));
  if (kind === 'bodyweight' && !loaded) return max(s.sets.map((x) => x.reps));
  const e = best1Rm(s.sets);
  return e == null ? null : fromKg(e, unit);
}

export default function ExerciseDetail() {
  const t = useTheme();
  const router = useRouter();
  const { db, settings: { unit } } = useData();
  const params = useLocalSearchParams<{ id: string }>();
  const id = Number(params.id);
  const [editing, setEditing] = useState(false);
  const [limit, setLimit] = useState(10);
  const data = useLive(async () => ({ exercise: await getExercise(db, id), sessions: await exerciseSessions(db, id) }), [db, id]);
  if (!data) return <Screen back title=""><Loading /></Screen>;
  const { exercise: e, sessions } = data;
  if (!e) return <Screen back title="Exercise"><T tone="soft">This exercise was not found.</T></Screen>;

  const loaded = sessions.some((s) => s.sets.some((x) => x.weightKg));
  const byWeight = e.kind === 'weight' || (e.kind === 'bodyweight' && loaded);
  const measured = e.kind === 'cardio' && sessions.some((s) => s.sets.some((x) => x.meters)) ? distanceUnit(unit) : e.kind === 'cardio' ? 'min' : e.kind === 'time' ? 's' : byWeight ? unit : 'reps';
  const first = sessions[sessions.length - 1];
  const points: LinePoint[] = [...sessions].reverse().flatMap((s) => {
    const value = measure(e.kind, s, loaded, unit);
    return value == null ? [] : [{ x: daysBetween(first!.day, s.day), value: +value.toFixed(1), label: shortDate(s.day), detail: `${longDate(s.day)}: ${s.sets.map((x) => describeSet(x, e.kind, unit)).join(', ')}` }];
  });
  const r = recordsFrom(sessions);
  const records: [string, string][] = [];
  if (r.best1RmKg) records.push(['Estimated one-rep max', `${Math.round(fromKg(r.best1RmKg, unit))} ${unit}`]);
  if (r.heaviestKg) records.push(['Heaviest weight', `${formatWeight(r.heaviestKg, unit)} ${unit}`]);
  if (r.bestVolumeKg) records.push(['Most lifted in a session', `${Math.round(fromKg(r.bestVolumeKg, unit)).toLocaleString('en-US')} ${unit}`]);
  if (!byWeight && r.mostReps) records.push(['Most reps', String(r.mostReps)]);
  if (e.kind === 'time' && r.longestSeconds) records.push(['Longest hold', `${r.longestSeconds} s`]);
  if (e.kind === 'cardio' && r.longestSeconds) records.push(['Longest session', formatDuration(r.longestSeconds)]);
  if (r.farthestMeters) records.push(['Farthest', `${formatDistance(r.farthestMeters, unit)} ${distanceUnit(unit)}`]);

  const goal = goalProgress(e, sessions);
  const goalText = e.goal_reps == null ? '' : e.goal_weight_kg != null ? `${formatWeight(e.goal_weight_kg, unit)} ${unit} for ${e.goal_reps} ${e.goal_reps === 1 ? 'rep' : 'reps'}` : `${e.goal_reps} ${e.kind === 'time' ? 'seconds' : 'reps'}`;
  const lastPoint = points[points.length - 1];
  const change = points.length > 1 ? lastPoint!.value - points[0]!.value : 0;
  const what = byWeight ? 'estimated max' : e.kind === 'cardio' ? '' : e.kind === 'time' ? 'best hold' : 'best set';

  return (
    <Screen back title={e.name}>
      <T tone="soft">{describeExercise(e)}</T>
      {points.length ? (
        <View style={{ marginTop: 16 }}>
          <LineChart points={points} unit={measured} headline={`${lastPoint!.value} ${measured} ${what}`.trim()}
            sub={points.length > 1 ? `${change >= 0 ? 'Up' : 'Down'} ${Math.abs(+change.toFixed(1))} ${measured} since ${points[0]!.label}` : 'Train it again to see a trend'}
            describe={`${e.name}: ${points.length} sessions, from ${points[0]!.value} to ${lastPoint!.value} ${measured}`} />
          {byWeight ? <T v="small" tone="soft">Estimated from your best set with the Epley formula. Tap the chart for a session.</T> : null}
        </View>
      ) : <T tone="soft" style={{ paddingVertical: 24 }}>No sets logged yet. Your progress shows up here after your first workout with it.</T>}

      {e.kind !== 'cardio' ? (
        <Section title="Goal" action={goal ? undefined : null}>
          {goal ? (
            <View style={{ gap: 8 }}>
              <T v="strong">{goalText}</T>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: t.line, overflow: 'hidden' }}><View style={{ height: 8, width: `${goal.fraction * 100}%`, backgroundColor: goal.reached ? t.good : t.ink }} /></View>
              <T tone={goal.reached ? 'good' : 'soft'}>{goal.reached ? 'Reached. Time for the next one.' : `${Math.round(goal.fraction * 100)}% there${e.goal_weight_kg != null ? ', by estimated max' : ''}`}</T>
            </View>
          ) : null}
          <Button kind="secondary" label={goal ? 'Change goal' : 'Set a goal'} onPress={() => setEditing(true)} style={{ marginTop: goal ? 12 : 0 }} />
        </Section>
      ) : null}
      {records.length ? <Section title="Records">{records.map(([k, v]) => <Row key={k} title={k} value={v} />)}</Section> : null}
      {sessions.length ? (
        <Section title="History">
          {sessions.slice(0, limit).map((s) => <Row key={s.workoutId} title={longDate(s.day)} detail={s.sets.map((x) => describeSet(x, e.kind, unit)).join(',  ')} onPress={() => router.push({ pathname: '/workout/[id]', params: { id: s.workoutId } })} />)}
          {sessions.length > limit ? <Button kind="secondary" label="Show more" onPress={() => setLimit(limit + 20)} style={{ marginTop: 12 }} /> : null}
        </Section>
      ) : null}
      <GoalSheet key={String(editing)} open={editing} onClose={() => setEditing(false)} weighted={e.kind === 'weight'} optionalWeight={e.kind === 'bodyweight'} time={e.kind === 'time'} unit={unit}
        start={{ weight: e.goal_weight_kg != null ? formatWeight(e.goal_weight_kg, unit) : '', reps: e.goal_reps != null ? String(e.goal_reps) : '' }} canClear={goal != null}
        onSave={(g) => { void setExerciseGoal(db, id, g).then(dataChanged); setEditing(false); }} />
    </Screen>
  );
}

function GoalSheet({ open, onClose, weighted, optionalWeight, time, unit, start, canClear, onSave }: {
  open: boolean; onClose: () => void; weighted: boolean; optionalWeight: boolean; time: boolean; unit: WeightUnit; start: { weight: string; reps: string }; canClear: boolean;
  onSave: (g: { weightKg: number | null; reps: number } | null) => void;
}) {
  const [weight, setWeight] = useState(start.weight);
  const [reps, setReps] = useState(start.reps || (weighted ? '1' : ''));
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const r = Math.round(parseNumber(reps) ?? 0);
    const w = parseNumber(weight);
    if (r < 1 || (weighted && !w) || (weight.trim() && w == null)) { setError(weighted ? 'Enter a weight and at least 1 rep.' : 'Enter a number.'); return; }
    onSave({ weightKg: w ? toKg(w, unit) : null, reps: r });
  };
  return (
    <Sheet open={open} onClose={onClose} title="Goal">
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {weighted || optionalWeight ? <Field style={{ flex: 1 }} label={optionalWeight ? 'Added weight' : 'Weight'} suffix={unit} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" autoFocus={weighted} /> : null}
        <Field style={{ flex: 1 }} label={time ? 'Seconds' : 'Reps'} value={reps} onChangeText={setReps} keyboardType="number-pad" autoFocus={!weighted} onSubmitEditing={save} />
      </View>
      {error ? <T v="small" tone="bad">{error}</T> : null}
      <Button label="Save goal" onPress={save} />
      {canClear ? <Button kind="danger" label="Remove goal" onPress={() => onSave(null)} /> : null}
    </Sheet>
  );
}
