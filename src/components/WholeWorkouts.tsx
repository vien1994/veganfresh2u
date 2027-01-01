import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { getWorkout, lastTimes, listRoutines, planFrom, workoutsBetween, type Plan } from '../db/workouts';
import { addDays, relativeDay } from '../domain/dates';
import { useData } from '../lib/data';
import { useLive } from '../lib/live';
import { describeLast, slotSummary } from '../lib/training';
import { useToday } from '../lib/useToday';
import { GUTTER } from '../theme';
import { Sheet } from './overlays';
import { SaveWorkout } from './SaveWorkout';
import { Button, Card, T } from './ui';

type Ready = { key: string; name: string; detail: string; plan: Plan; savedId: number | null };

/** Saved and recent workouts, to add all their exercises in one go. */
export function WholeWorkouts({ onPick }: { onPick: (p: Plan) => void }) {
  const router = useRouter();
  const day = useToday();
  const { db, settings: { unit, suggest } } = useData();
  const [open, setOpen] = useState<Ready | null>(null);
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
    return { ready, last: await lastTimes(db) };
  }, [db, day]);
  if (!data) return null;
  const tile = (key: string, name: string, detail: string, onPress: () => void) => (
    <Pressable key={key} accessibilityRole="button" accessibilityLabel={`${name}, ${detail}`} onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      <Card style={{ marginTop: 0, borderRadius: 20, paddingVertical: 12, paddingHorizontal: 16, minWidth: 112, maxWidth: 190 }}>
        <T v="strong" numberOfLines={1}>{name}</T>
        <T v="small" tone="soft" numberOfLines={1}>{detail}</T>
      </Card>
    </Pressable>
  );
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -GUTTER, marginBottom: 12, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: GUTTER, gap: 10 }}>
        {data.ready.map((r) => tile(r.key, r.name, r.detail, () => setOpen(r)))}
        {tile('programs', 'Programs', 'Ready-made plans', () => router.push('/programs'))}
      </ScrollView>
      <Sheet open={open != null} onClose={() => setOpen(null)} title={open?.name ?? ''}>
        <View style={{ gap: 6 }}>
          {open?.plan.slots.map((s, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 12 }}><T style={{ flex: 1 }}>{s.name}</T><T tone="soft">{suggest ? slotSummary(s) : describeLast(data.last.get(s.exerciseId), s.kind, unit)}</T></View>
          ))}
        </View>
        <Button label="Add these exercises" onPress={() => { const p = open!.plan; setOpen(null); onPick(p); }} />
        {open?.savedId != null ? <Button kind="secondary" label="Edit" onPress={() => { const id = open.savedId!; setOpen(null); router.push({ pathname: '/routine/[id]', params: { id } }); }} />
          : <Button kind="secondary" label="Save for later" onPress={() => { setSaving(open); setOpen(null); }} />}
      </Sheet>
      <SaveWorkout plan={saving?.plan ?? null} suggestion={saving?.name ?? ''} onClose={() => setSaving(null)} />
    </>
  );
}
