import { usePreventRemove, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useOverlays } from '../../components/overlays';
import { Stepper } from '../../components/Stepper';
import { Button, Field, IconButton, Loading, Rule, Screen, T } from '../../components/ui';
import { defaultSlot, deleteRoutine, listRoutines, saveRoutine, type Slot } from '../../db/workouts';
import { formatDuration } from '../../domain/units';
import { useData } from '../../lib/data';
import { askForExercise } from '../../lib/handoff';
import { dataChanged } from '../../lib/live';
import { slotSummary } from '../../lib/training';

export default function EditRoutine() {
  const router = useRouter();
  const navigation = useNavigation();
  const { db } = useData();
  const { ask, toast } = useOverlays();
  const params = useLocalSearchParams<{ id: string }>();
  const id = params.id === 'new' ? null : Number(params.id);
  const [name, setName] = useState('');
  const [slots, setSlots] = useState<Slot[] | null>(id == null ? [] : null);
  const [open, setOpen] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (id == null) return;
    void listRoutines(db).then((all) => {
      const r = all.find((x) => x.id === id);
      if (r) { setName(r.name); setSlots(r.slots); } else router.back();
    });
  }, [db, id, router]);

  usePreventRemove(dirty, ({ data }) => {
    ask({ title: 'Leave without saving?', message: 'Your changes to this routine will be lost.', actions: [{ label: 'Discard changes', danger: true, run: () => { setDirty(false); navigation.dispatch(data.action); } }] });
  });

  if (!slots) return <Screen back title="Routine"><Loading /></Screen>;
  const edit = (next: Slot[]) => { setSlots(next); setDirty(true); };
  const patch = (i: number, p: Partial<Slot>) => edit(slots.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const move = (i: number, by: number) => {
    const next = [...slots];
    const [s] = next.splice(i, 1);
    next.splice(i + by, 0, s!);
    edit(next);
    setOpen(i + by);
  };
  const add = () => {
    askForExercise((e) => {
      setSlots((s) => [...(s ?? []), { exerciseId: e.id, name: e.name, kind: e.kind, ...defaultSlot(e.kind) }]);
      setDirty(true);
    });
    router.push('/pick-exercise');
  };
  const leave = () => { setDirty(false); setTimeout(() => router.back(), 0); };
  const save = async () => {
    setChecked(true);
    if (!name.trim() || !slots.length) return;
    await saveRoutine(db, { id, name: name.trim(), slots });
    dataChanged();
    toast('Routine saved');
    leave();
  };
  const remove = () => ask({
    title: `Delete ${name}?`, message: 'Workouts you already did with it stay in your history.',
    actions: [{ label: 'Delete routine', danger: true, run: () => { void deleteRoutine(db, id!).then(() => { dataChanged(); leave(); }); } }],
  });

  return (
    <Screen back title={id == null ? 'New routine' : 'Edit routine'} right={id != null ? <IconButton icon="trash-can-outline" label="Delete routine" onPress={remove} /> : undefined}
      footer={<Button label="Save routine" onPress={() => void save()} />}>
      <Field label="Name" value={name} onChangeText={(v) => { setName(v); setDirty(true); }} placeholder="Upper body" error={checked && !name.trim() ? 'Give it a name.' : null} />
      <View style={{ marginTop: 24 }}>
        <Rule heavy />
        {slots.map((s, i) => {
          const expanded = open === i;
          const [unit, step, top] = s.kind === 'time' ? ['Seconds', 5, 600] as const : s.kind === 'cardio' ? ['Minutes', 5, 300] as const : ['Reps', 1, 50] as const;
          return (
            <View key={`${s.exerciseId}-${i}`}>
              <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 60 }}>
                <View style={{ flex: 1 }}>
                  <T v="strong">{s.name}</T>
                  <T v="small" tone="soft">{slotSummary(s)}{s.restSeconds ? `, rest ${formatDuration(s.restSeconds)}` : ''}</T>
                </View>
                <IconButton icon={expanded ? 'chevron-up' : 'tune-variant'} label={expanded ? 'Close' : `Change ${s.name}`} onPress={() => setOpen(expanded ? null : i)} />
              </View>
              {expanded ? (
                <View style={{ paddingBottom: 12 }}>
                  <Stepper label="Sets" value={s.sets} min={1} max={12} onChange={(sets) => patch(i, { sets })} />
                  <Stepper label={`${unit}, from`} value={s.repMin} min={1} max={top} step={step} onChange={(repMin) => patch(i, { repMin, repMax: Math.max(repMin, s.repMax) })} />
                  <Stepper label={`${unit}, up to`} value={s.repMax} min={1} max={top} step={step} onChange={(repMax) => patch(i, { repMax, repMin: Math.min(repMax, s.repMin) })} />
                  <Stepper label="Rest" value={s.restSeconds} min={0} max={600} step={15} format={formatDuration} onChange={(restSeconds) => patch(i, { restSeconds })} />
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                    <Button kind="secondary" icon="arrow-up" label="Up" disabled={i === 0} onPress={() => move(i, -1)} style={{ flex: 1 }} />
                    <Button kind="secondary" icon="arrow-down" label="Down" disabled={i === slots.length - 1} onPress={() => move(i, 1)} style={{ flex: 1 }} />
                    <Button kind="danger" label="Remove" onPress={() => { edit(slots.filter((_, j) => j !== i)); setOpen(null); }} style={{ flex: 1 }} />
                  </View>
                </View>
              ) : null}
              <Rule />
            </View>
          );
        })}
        {checked && !slots.length ? <T v="small" tone="bad" style={{ paddingTop: 12 }}>Add at least one exercise.</T> : null}
        <Button kind="secondary" icon="plus" label="Add exercise" onPress={add} style={{ marginTop: 16 }} />
      </View>
    </Screen>
  );
}
