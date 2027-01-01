import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { GoalSheet } from '../../components/GoalSheet';
import { LineChart, type LinePoint } from '../../components/charts';
import { Button, Card, Loading, Meter, Row, Screen, Section, T } from '../../components/ui';
import { exerciseSessions, getExercise, goalProgress, recordsFrom, type Session } from '../../db/workouts';
import { daysBetween, longDate, shortDate } from '../../domain/dates';
import { topSet, type ExerciseKind } from '../../domain/training';
import { formatDuration, formatWeight, fromKg, type WeightUnit } from '../../domain/units';
import { useData } from '../../lib/data';
import { useLive } from '../../lib/live';
import { describeExercise, describeSet, distanceUnit, formatDistance, countOf, describeGoal } from '../../lib/training';

/** The one number that shows progress for this kind of exercise. */
function measure(kind: ExerciseKind, s: Session, loaded: boolean, unit: WeightUnit): number | null {
  const max = (xs: (number | null)[]) => Math.max(0, ...xs.map((x) => x ?? 0)) || null;
  if (kind === 'cardio') { const m = max(s.sets.map((x) => x.meters)); return m ? +formatDistance(m, unit) : (max(s.sets.map((x) => x.seconds)) ?? 0) / 60 || null; }
  if (kind === 'time') return max(s.sets.map((x) => x.seconds));
  if (kind === 'bodyweight' && !loaded) return max(s.sets.map((x) => x.reps));
  const kg = topSet(s.sets)?.weightKg;
  return kg ? fromKg(kg, unit) : null;
}

export default function ExerciseDetail() {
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
    return value == null ? [] : [{ x: daysBetween(first!.day, s.day), value: +value.toFixed(2), label: shortDate(s.day), detail: `${longDate(s.day)}: ${s.sets.map((x) => describeSet(x, e.kind, unit)).join(', ')}` }];
  });
  const r = recordsFrom(sessions);
  const records: [string, string][] = [];
  const top = topSet(sessions.flatMap((s) => s.sets));
  if (top?.weightKg) records.push(['Heaviest weight', `${formatWeight(top.weightKg, unit)} ${unit} × ${top.reps}`]);
  if (!byWeight && r.mostReps) records.push(['Most reps', String(r.mostReps)]);
  if (e.kind === 'time' && r.longestSeconds) records.push(['Longest hold', `${r.longestSeconds} s`]);
  if (e.kind === 'cardio' && r.longestSeconds) records.push(['Longest session', formatDuration(r.longestSeconds)]);
  if (r.farthestMeters) records.push(['Farthest', `${formatDistance(r.farthestMeters, unit)} ${distanceUnit(unit)}`]);

  const goal = goalProgress(e, sessions);
  const goalReps = countOf(e.goal_reps ?? 0, e.kind);
  const lastPoint = points[points.length - 1];
  const change = points.length > 1 ? lastPoint!.value - points[0]!.value : 0;
  const what = byWeight ? 'heaviest set' : e.kind === 'cardio' ? '' : e.kind === 'time' ? 'best hold' : 'best set';

  return (
    <Screen back title={e.name}>
      <T tone="soft" style={{ paddingHorizontal: 6 }}>{describeExercise(e)}</T>
      {points.length ? (
        <Card>
          <LineChart points={points} unit={measured} headline={`${lastPoint!.value} ${measured} ${what}`.trim()}
            sub={points.length > 1 ? `${change >= 0 ? 'Up' : 'Down'} ${Math.abs(+change.toFixed(1))} ${measured} since ${points[0]!.label}` : 'Train it again to see a trend'}
            describe={`${e.name}: ${points.length} sessions, from ${points[0]!.value} to ${lastPoint!.value} ${measured}`} />
          {byWeight ? <T v="small" tone="soft">Each point is your heaviest set that day. Tap one to see every set.</T> : null}
        </Card>
      ) : <T tone="soft" style={{ paddingVertical: 24 }}>No sets logged yet. Your progress shows up here after your first workout with it.</T>}

      {e.kind !== 'cardio' ? (
        <Section title="Goal" action={goal ? undefined : null}>
          {goal ? (
            <View style={{ gap: 8 }}>
              <T v="strong">{describeGoal(e, unit)}</T>
              <Meter fraction={goal.fraction} />
              <T tone={goal.reached ? 'good' : 'soft'}>{goal.reached ? 'Reached. Time for the next one.' : `${Math.round(goal.fraction * 100)}% there${e.goal_weight_kg == null ? '' : goal.best ? `. Heaviest for ${goalReps} or more: ${formatWeight(goal.best, unit)} ${unit}` : `. No set of ${goalReps} or more yet`}`}</T>
            </View>
          ) : null}
          <Button kind="secondary" label={goal ? 'Change goal' : 'Set a goal'} onPress={() => setEditing(true)} style={{ marginTop: goal ? 12 : 0 }} />
        </Section>
      ) : null}
      {records.length ? <Section title="Records">{records.map(([k, v]) => <Row key={k} title={k} value={v} />)}</Section> : null}
      {sessions.length ? (
        <Section title="History">
          {sessions.slice(0, limit).map((s) => <Row key={s.workoutId} title={longDate(s.day)} detail={s.sets.map((x) => describeSet(x, e.kind, unit)).join(',  ')} onPress={() => router.dismissTo({ pathname: '/workouts', params: { day: s.day, at: Date.now() } })} />)}
          {sessions.length > limit ? <Button kind="secondary" label="Show more" onPress={() => setLimit(limit + 20)} style={{ marginTop: 12 }} /> : null}
        </Section>
      ) : null}
      {editing ? <GoalSheet exercise={e} onClose={() => setEditing(false)} /> : null}
    </Screen>
  );
}
