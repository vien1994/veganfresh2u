import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useOverlays } from '../../components/overlays';
import { SaveWorkout } from '../../components/SaveWorkout';
import { Button, Icon, IconButton, Loading, Row, Screen, Section, T } from '../../components/ui';
import { deleteWorkout, exerciseSessions, getWorkout, newRecord, planFrom, recordsFrom, type Plan } from '../../db/workouts';
import { longDate } from '../../domain/dates';
import { volumeKg } from '../../domain/training';
import { formatCount, formatDuration, fromKg } from '../../domain/units';
import { useData } from '../../lib/data';
import { dataChanged, useLive } from '../../lib/live';
import { describeTimed } from '../../lib/training';

export default function WorkoutDetail() {
  const router = useRouter();
  const { db, settings: { unit } } = useData();
  const { ask } = useOverlays();
  const params = useLocalSearchParams<{ id: string; finished?: string }>();
  const [saving, setSaving] = useState<Plan | null>(null);
  const data = useLive(async () => {
    const workout = await getWorkout(db, Number(params.id));
    if (!workout) return null;
    const records = await Promise.all(workout.exercises.map(async (x) => {
      const before = recordsFrom(await exerciseSessions(db, x.exercise.id, { before: workout.startedAt }));
      const found = new Set(x.sets.filter((s) => !s.warmup).map((s) => newRecord(x.exercise.kind, s, before)).filter((r) => r != null));
      return [...found].sort((a, b) => Number(b === 'Heaviest weight') - Number(a === 'Heaviest weight'))[0] ?? null;
    }));
    return { workout, records };
  }, [db, params.id]);
  if (data === undefined) return <Screen back title="Workout"><Loading /></Screen>;
  if (!data) return <Screen back title="Workout"><T tone="soft">This workout was deleted.</T></Screen>;
  const { workout: w, records } = data;
  const sets = w.exercises.flatMap((x) => x.sets).filter((s) => !s.warmup);
  const volume = volumeKg(sets);
  const count = records.filter(Boolean).length;
  const stats: [string, string][] = [
    ...(w.endedAt !== w.startedAt ? [['Time', formatDuration(((w.endedAt ?? Date.now()) - w.startedAt) / 1000)] as [string, string]] : []), ['Sets', String(sets.length)],
    ...(volume ? [['Lifted', `${formatCount(fromKg(volume, unit))} ${unit}`] as [string, string]] : []),
  ];
  return (
    <Screen back={params.finished ? 'close' : true} title={params.finished ? 'Workout saved' : w.name}
      right={<IconButton icon="trash-can-outline" label="Delete workout" onPress={() => ask({ title: 'Delete this workout?', message: 'Its sets leave your history and progress. This cannot be undone.', actions: [{ label: 'Delete workout', danger: true, run: () => { void deleteWorkout(db, w.id).then(() => { dataChanged(); router.back(); }); } }] })} />}
      footer={params.finished ? <Button label="Done" onPress={() => router.back()} /> : undefined}>
      {params.finished ? <T v="title">{w.name}</T> : null}
      <T tone="soft">{longDate(w.day)}</T>
      <View style={{ flexDirection: 'row', gap: 20, marginTop: 16 }}>
        {stats.map(([k, v]) => <View key={k} accessible><T v="heading">{v}</T><T v="small" tone="soft">{k}</T></View>)}
      </View>
      {count ? <T v="strong" tone="good" style={{ marginTop: 16 }}>{count === 1 ? '1 new record' : `${count} new records`}</T> : null}
      <Section>
        {w.exercises.map((x, i) => (
          <Row key={x.id} title={x.exercise.name} detailLines={0} detail={x.sets.map((s) => `${s.warmup ? 'warm-up ' : ''}${describeTimed(s, x.exercise.kind, unit)}`).join(',  ')}
            onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: x.exercise.id } })}
            right={records[i] ? <View accessible accessibilityLabel={`New record: ${records[i]}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: 110 }}><Icon name="trophy-outline" size={18} /><T v="small" style={{ flexShrink: 1 }}>{records[i]}</T></View> : undefined} />
        ))}
      </Section>
      {w.routineId == null ? <Button kind="secondary" icon="bookmark-outline" label="Save to do again" onPress={() => setSaving(planFrom(w))} style={{ marginTop: 12 }} /> : null}
      <SaveWorkout plan={saving} suggestion={w.name} onClose={() => setSaving(null)} />
    </Screen>
  );
}
