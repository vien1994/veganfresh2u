import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { ExerciseList } from '../../components/ExerciseList';
import { LogStyleSheet, Pill, styleOf } from '../../components/LogStyle';
import { Sheet } from '../../components/overlays';
import { SaveWorkout } from '../../components/SaveWorkout';
import { Button, Card, Screen, T, TextButton } from '../../components/ui';
import { activeWorkoutId, addToWorkout, getWorkout, lastTimes, listRoutines, planFrom, slotsFor, workoutsBetween, type Exercise, type Plan } from '../../db/workouts';
import { addDays, relativeDay } from '../../domain/dates';
import { useData } from '../../lib/data';
import { dataChanged, useLive } from '../../lib/live';
import { describeLast, slotSummary, useTraining } from '../../lib/training';
import { useToday } from '../../lib/useToday';
import { GUTTER } from '../../theme';

type Ready = { key: string; name: string; detail: string; plan: Plan; savedId: number | null };

export default function Train() {
  const router = useRouter();
  const day = useToday();
  const { db, settings: { unit, logStyle }, update } = useData();
  const { start } = useTraining();
  const [picks, setPicks] = useState<Exercise[]>([]);
  const [open, setOpen] = useState<Ready | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [saving, setSaving] = useState<Ready | null>(null);

  const data = useLive(async () => {
    const saved = await listRoutines(db);
    const recent = (await workoutsBetween(db, addDays(day, -28), day)).filter((w) => !saved.some((s) => s.name === w.name));
    const unique = recent.filter((w, i) => recent.findIndex((x) => x.name === w.name) === i).slice(0, 3);
    const past = await Promise.all(unique.map((w) => getWorkout(db, w.id)));
    const ready: Ready[] = [
      ...past.filter((w) => w != null).map((w) => ({ key: `w${w.id}`, name: w.name, detail: relativeDay(w.day, day), plan: planFrom(w), savedId: null })),
      ...saved.map((r) => ({ key: `r${r.id}`, name: r.name, detail: r.lastDay ? relativeDay(r.lastDay, day) : 'Saved', plan: r, savedId: r.id })),
    ];
    return { active: await activeWorkoutId(db), ready, last: await lastTimes(db) };
  }, [db, day]);
  const active = data?.active ?? null;

  const toggle = (e: Exercise) => setPicks((p) => (p.some((x) => x.id === e.id) ? p.filter((x) => x.id !== e.id) : [...p, e]));
  const go = async () => {
    if (active != null) {
      if (picks.length) await addToWorkout(db, active, picks);
      dataChanged();
      router.push('/workout');
    } else await start(picks.length ? { id: null, name: null, slots: await slotsFor(db, picks) } : null);
    setPicks([]);
  };
  const count = `${picks.length} ${picks.length === 1 ? 'exercise' : 'exercises'}`;
  const cta = active != null ? (picks.length ? `Add ${count} to your workout` : 'Resume workout') : picks.length ? `Start with ${count}` : 'Start empty, add as you go';

  const style = styleOf(logStyle);

  return (
    <Screen tab title="Train" scroll={false} right={<TextButton label="Programs" onPress={() => router.push('/programs')} style={{ paddingHorizontal: 8 }} />}
      footer={<Button label={cta} disabled={!data} onPress={() => void go()} />}>
      <ExerciseList title={data?.ready.length ? 'Or pick anything' : 'Pick anything'} picked={picks.map((e) => e.id)} onToggle={toggle}
        header={<>
          {style ? <View style={{ flexDirection: 'row', marginBottom: 12 }}><Pill icon={style.icon} label={style.label} hint="How you log" onPress={() => setChoosing(true)} /></View> : null}
          {data?.ready.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -GUTTER, marginBottom: 12, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: GUTTER, gap: 10 }}>
            {data.ready.map((r) => (
              <Pressable key={r.key} accessibilityRole="button" accessibilityLabel={`${r.name}, ${r.detail}`} onPress={() => setOpen(r)} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
                <Card style={{ marginTop: 0, borderRadius: 20, paddingVertical: 12, paddingHorizontal: 16, minWidth: 112, maxWidth: 190 }}>
                  <T v="strong" numberOfLines={1}>{r.name}</T>
                  <T v="small" tone="soft">{r.detail}</T>
                </Card>
              </Pressable>
            ))}
          </ScrollView>
          ) : null}
        </>} />
      <Sheet open={open != null} onClose={() => setOpen(null)} title={open?.name ?? ''}>
        <View style={{ gap: 6 }}>
          {open?.plan.slots.map((s, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 12 }}><T style={{ flex: 1 }}>{s.name}</T><T tone="soft">{logStyle === 'targets' ? slotSummary(s) : describeLast(data?.last.get(s.exerciseId), s.kind, unit)}</T></View>
          ))}
        </View>
        {active == null ? <Button label="Start" onPress={() => { const p = open!.plan; setOpen(null); void start(p); }} /> : <T tone="soft">Finish your current workout before starting another.</T>}
        {open?.savedId != null ? <Button kind="secondary" label="Edit" onPress={() => { const id = open.savedId!; setOpen(null); router.push({ pathname: '/routine/[id]', params: { id } }); }} />
          : <Button kind="secondary" label="Save for later" onPress={() => { setSaving(open); setOpen(null); }} />}
      </Sheet>
      <LogStyleSheet open={choosing} onClose={() => setChoosing(false)} value={logStyle} onPick={(s) => { setChoosing(false); void update({ logStyle: s }); }} />
      <SaveWorkout plan={saving?.plan ?? null} suggestion={saving?.name ?? ''} onClose={() => setSaving(null)} />
    </Screen>
  );
}
