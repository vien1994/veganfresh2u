import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useOverlays } from '../../components/overlays';
import { SaveWorkout } from '../../components/SaveWorkout';
import { Button, IconButton, Loading, Row, Screen, Section, T, TextButton } from '../../components/ui';
import { LogExercise } from '../../components/workout/LogExercise';
import { useExerciseSheets } from '../../components/workout/useExerciseSheets';
import { workoutsBetween, type Plan } from '../../db/workouts';
import { addDays, longDate, relativeDay, relativeDayInline } from '../../domain/dates';
import { volumeKg } from '../../domain/training';
import { formatCount, formatDuration, fromKg } from '../../domain/units';
import { useData } from '../../lib/data';
import { useDayLog } from '../../lib/dayLog';
import { askForExercises } from '../../lib/handoff';
import { useLive } from '../../lib/live';
import { useToday } from '../../lib/useToday';

const sets = (n: number) => `${n} ${n === 1 ? 'set' : 'sets'}`;

/** The training log, one day at a time. Everything saves as it is typed: nothing to start, finish or resume. */
export default function Workouts() {
  const router = useRouter();
  const { db, settings: { unit, suggest } } = useData();
  const { ask, toast } = useOverlays();
  const today = useToday();
  const params = useLocalSearchParams<{ day?: string; at?: string }>();
  const [day, setDay] = useState(params.day ?? today);
  const [open, setOpen] = useState<{ ids: number[]; focus: number | null }>({ ids: [], focus: null });
  const [limit, setLimit] = useState(10);
  const [saving, setSaving] = useState<Plan | null>(null);
  const go = (to: string) => { setDay(to); setOpen({ ids: [], focus: null }); };
  useEffect(() => { if (params.day) { setDay(params.day); setOpen({ ids: [], focus: null }); } }, [params.day, params.at]);
  useEffect(() => { setDay((d) => (d === addDays(today, -1) ? today : d)); }, [today]);

  const log = useDayLog(day);
  const { menu, edit, sheets } = useExerciseSheets(log, false);
  const earlier = useLive(() => workoutsBetween(db, '0000-01-01', addDays(today, -1)), [db, today]);
  const logged = (log.data?.exercises ?? []).flatMap((x) => x.sets).filter((s) => !s.warmup);
  const lifted = volumeKg(logged);

  const add = () => {
    const ticket = askForExercises((p) => { void log.add(p).then((ids) => setOpen((o) => ({ ids: [...o.ids, ...ids], focus: ids.length === 1 ? ids[0]! : null }))); });
    router.push({ pathname: '/pick-exercise', params: { ask: ticket, whole: '1' } });
  };
  const more = () => ask({
    title: log.data?.name ?? '', actions: [
      { label: 'Save to do again', icon: 'bookmark-outline', run: () => setSaving(log.asPlan()) },
      { label: 'Delete this log', icon: 'trash-can-outline', danger: true, run: () => ask({ title: `Delete everything logged ${relativeDayInline(day, today) === relativeDay(day, today) ? 'on ' : ''}${relativeDayInline(day, today)}?`, message: 'Its sets leave your history and progress. This cannot be undone.', actions: [{ label: 'Delete', danger: true, run: () => void log.clear() }] }) },
    ],
  });

  return (
    <Screen tab footer={<Button icon="plus" label="Add exercise" onPress={add} />}
      headerBelow={(
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, minHeight: 64 }}>
          <IconButton round icon="chevron-left" size={28} label="Previous day" onPress={() => go(addDays(day, -1))} />
          <View style={{ alignItems: 'center' }}>
            <T v="heading" accessibilityRole="header">{relativeDay(day, today)}</T>
            {day !== today ? <T v="small" tone="soft">{longDate(day)}</T> : null}
          </View>
          <IconButton round icon="chevron-right" size={28} label="Next day" disabled={day >= today} onPress={() => go(addDays(day, 1))} />
        </View>
      )}>
      {!log.data ? <Loading /> : (
        <>
          {logged.length ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 6, minHeight: 52 }}>
              <View style={{ flex: 1 }}>
                <T v="heading" numberOfLines={1}>{log.data.name}</T>
                <T v="small" tone="soft">{[sets(logged.length), lifted ? `${formatCount(fromKg(lifted, unit))} ${unit} lifted` : ''].filter(Boolean).join(', ')}</T>
              </View>
              <IconButton icon="dots-horizontal" label="Save or delete this log" onPress={more} />
            </View>
          ) : !log.data.exercises.length ? <T tone="soft" style={{ textAlign: 'center', paddingVertical: 28 }}>{day === today ? 'Nothing logged yet today.' : 'Nothing logged on this day.'}</T> : null}
          {log.data.exercises.map((x) => (
            <LogExercise key={`${day}:${x.exercise.id}:${unit}`} x={x} past={log.data!.past.get(x.exercise.id)!} unit={unit} suggest={suggest} focus={open.focus === x.exercise.id}
              open={!x.sets.length || open.ids.includes(x.exercise.id)} onOpen={() => setOpen((o) => ({ ids: [...o.ids, x.exercise.id], focus: x.exercise.id }))}
              onLog={(v, warmup) => { setOpen((o) => ({ ...o, ids: [...o.ids, x.exercise.id] })); void log.log(x, v, warmup); }}
              onProblem={toast} onMenu={() => menu(x)} onEdit={(s) => edit(x, s)} />
          ))}
        </>
      )}
      {day === today && earlier?.length ? (
        <Section title="Earlier">
          {earlier.slice(0, limit).map((w) => (
            <Row key={w.id} title={w.name} onPress={() => go(w.day)}
              detail={[relativeDay(w.day, today), sets(w.sets), w.volumeKg ? `${formatCount(fromKg(w.volumeKg, unit))} ${unit} lifted` : '', w.endedAt > w.startedAt ? formatDuration((w.endedAt - w.startedAt) / 1000) : ''].filter(Boolean).join(', ')} />
          ))}
          {earlier.length > limit ? <TextButton label="Show more" onPress={() => setLimit(limit + 30)} /> : null}
        </Section>
      ) : null}
      {day !== today ? <TextButton label="Back to today" onPress={() => go(today)} style={{ alignSelf: 'center', paddingHorizontal: 20, marginTop: 8 }} /> : null}
      {sheets}
      <SaveWorkout plan={saving} suggestion={log.data?.name ?? ''} onClose={() => setSaving(null)} />
    </Screen>
  );
}
