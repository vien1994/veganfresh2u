import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, IconButton, Loading, Row, Screen, Section, T, TextButton } from '../../components/ui';
import { PROGRAMS } from '../../db/exercises';
import { activeWorkoutId, listRoutines, nextRoutine, workoutsBetween } from '../../db/workouts';
import { relativeDay, relativeDayInline } from '../../domain/dates';
import { formatCount, formatDuration, fromKg } from '../../domain/units';
import { useData } from '../../lib/data';
import { useLive } from '../../lib/live';
import { slotSummary, useTraining } from '../../lib/training';

export default function Train() {
  const router = useRouter();
  const { db, settings: { unit } } = useData();
  const { start, install } = useTraining();
  const [programs, setPrograms] = useState(false);
  const [limit, setLimit] = useState(10);
  const data = useLive(async () => ({
    active: await activeWorkoutId(db), routines: await listRoutines(db), history: await workoutsBetween(db, '0000', '9999'),
  }), [db]);
  if (!data) return <Screen tab title="Train"><Loading /></Screen>;
  const { active, routines, history } = data;
  const next = nextRoutine(routines);
  const showPrograms = programs || !routines.length;

  return (
    <Screen tab title="Train" right={<IconButton icon="plus" label="New routine" onPress={() => router.push('/routine/new')} />}>
      {active != null ? <Button label="Resume workout" icon="play" onPress={() => router.push('/workout')} /> : next ? (
        <View style={{ gap: 12 }}>
          <View>
            <T v="heading">Next: {next.name}</T>
            <T tone="soft">{next.slots.map((s) => s.name).slice(0, 4).join(', ')}{next.slots.length > 4 ? ` and ${next.slots.length - 4} more` : ''}</T>
          </View>
          <Button label={`Start ${next.name}`} onPress={() => void start(next)} />
        </View>
      ) : null}
      {active == null ? <TextButton label="Start an empty workout" onPress={() => void start(null)} /> : null}

      {routines.length ? (
        <Section title="Routines" action={<TextButton label={programs ? 'Hide programs' : 'Browse programs'} onPress={() => setPrograms(!programs)} />} style={{ marginTop: 16 }}>
          {routines.map((r) => (
            <Row key={r.id} title={r.name} detail={`${r.slots.length} ${r.slots.length === 1 ? 'exercise' : 'exercises'}${r.lastDay ? `, last done ${relativeDayInline(r.lastDay)}` : ', not done yet'}`}
              label={`Edit ${r.name}`} onPress={() => router.push({ pathname: '/routine/[id]', params: { id: r.id } })}
              right={active == null ? <IconButton icon="play-circle-outline" size={28} label={`Start ${r.name}`} onPress={() => void start(r)} style={{ marginRight: -8 }} /> : undefined} />
          ))}
        </Section>
      ) : null}

      {showPrograms ? (
        <Section title="Programs" style={{ marginTop: 16 }}>
          <T tone="soft" style={{ marginBottom: 8 }}>Each one adds its routines, which you can then change.</T>
          {PROGRAMS.map((p) => {
            const added = p.routines.every((r) => routines.some((x) => x.name === r.name));
            return (
              <View key={p.name} style={{ paddingVertical: 12, gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ flex: 1 }}><T v="strong">{p.name}</T><T v="small" tone="soft">{p.summary}</T></View>
                  <Button kind="secondary" label={added ? 'Added' : 'Add'} disabled={added} onPress={() => { void install(p); setPrograms(false); }} />
                </View>
                <T v="small" tone="soft">{p.routines.map((r) => `${r.name}: ${r.slots.slice(0, 3).map(([n]) => n).join(', ')}`).join('\n')}</T>
              </View>
            );
          })}
          <Button kind="secondary" icon="plus" label="Build my own routine" onPress={() => router.push('/routine/new')} />
        </Section>
      ) : null}

      {history.length ? (
        <Section title="History">
          {history.slice(0, limit).map((w) => (
            <Row key={w.id} title={w.name} detail={`${relativeDay(w.day)}, ${formatDuration((w.endedAt - w.startedAt) / 1000)}, ${w.sets} ${w.sets === 1 ? 'set' : 'sets'}${w.volumeKg ? `, ${formatCount(fromKg(w.volumeKg, unit))} ${unit} lifted` : ''}`}
              onPress={() => router.push({ pathname: '/workout/[id]', params: { id: w.id } })} />
          ))}
          {history.length > limit ? <TextButton label="Show more" onPress={() => setLimit(limit + 20)} /> : null}
        </Section>
      ) : null}
    </Screen>
  );
}
