import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Choices, Field, Icon, Row, Screen, T } from '../components/ui';
import { addExercise, getExercise, listExercises, type Exercise } from '../db/workouts';
import type { Equipment, ExerciseKind, Muscle } from '../domain/training';
import { useData } from '../lib/data';
import { answerExercise } from '../lib/handoff';
import { dataChanged, useLive } from '../lib/live';
import { describeExercise } from '../lib/training';

const MUSCLES: Muscle[] = ['Chest', 'Back', 'Shoulders', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Biceps', 'Triceps', 'Core', 'Cardio'];
const EQUIPMENT: Equipment[] = ['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight', 'Kettlebell'];

export default function PickExercise() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { db } = useData();
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState<Muscle | 'All'>('All');
  const [creating, setCreating] = useState(false);
  const all = useLive(() => listExercises(db), [db]);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const list = (all ?? []).filter((e) => (muscle === 'All' || e.muscle === muscle) && words.every((w) => `${e.name} ${e.muscle} ${e.equipment}`.toLowerCase().includes(w)));
  const pick = (e: Exercise) => { answerExercise(e); router.back(); };

  if (creating) return <Create name={query} muscle={muscle === 'All' ? 'Chest' : muscle} onDone={pick} />;
  return (
    <Screen back title="Add exercise" scroll={false} headerBelow={(
      <View style={{ paddingHorizontal: 20, gap: 4 }}>
        <Field value={query} onChangeText={setQuery} placeholder="Search exercises" autoCorrect={false} left={<View style={{ paddingLeft: 12 }}><Icon name="magnify" /></View>} />
        <Choices label="Muscle" value={muscle} onChange={setMuscle} options={(['All', ...MUSCLES] as const).map((m) => ({ key: m, label: m }))} />
      </View>
    )}>
      <FlatList data={list} keyExtractor={(e) => String(e.id)} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 + insets.bottom }}
        renderItem={({ item }) => <Row title={item.name} detail={describeExercise(item)} onPress={() => pick(item)} />}
        ListFooterComponent={(
          <View style={{ paddingTop: 16, gap: 10 }}>
            {all && !list.length ? <T tone="soft">Nothing here matches.</T> : null}
            <Button kind="secondary" icon="plus" label={query.trim() ? `Create “${query.trim()}”` : 'Create an exercise'} onPress={() => setCreating(true)} />
          </View>
        )} />
    </Screen>
  );
}

function Create({ name: startName, muscle: startMuscle, onDone }: { name: string; muscle: Muscle; onDone: (e: Exercise) => void }) {
  const { db } = useData();
  const [name, setName] = useState(startName.trim());
  const [muscle, setMuscle] = useState<Muscle>(startMuscle);
  const [equipment, setEquipment] = useState<Equipment>('Dumbbell');
  const [kind, setKind] = useState<ExerciseKind>(startMuscle === 'Cardio' ? 'cardio' : 'weight');
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!name.trim()) { setError('Give it a name.'); return; }
    const id = await addExercise(db, { name, muscle, equipment: kind === 'cardio' ? 'Cardio' : equipment, kind });
    if (id == null) { setError('You already have an exercise with that name.'); return; }
    dataChanged();
    onDone((await getExercise(db, id))!);
  };
  return (
    <Screen back title="Create exercise" footer={<Button label="Save and add" onPress={() => void save()} />}>
      <View style={{ gap: 16 }}>
        <Field label="Name" value={name} onChangeText={(v) => { setName(v); setError(null); }} error={error} autoFocus />
        <View><T v="smallStrong">What you record</T>
          <Choices wrap label="What you record" value={kind} onChange={setKind} options={[{ key: 'weight', label: 'Weight and reps' }, { key: 'bodyweight', label: 'Reps, added weight optional' }, { key: 'time', label: 'Seconds held' }, { key: 'cardio', label: 'Time and distance' }]} /></View>
        <View><T v="smallStrong">Main muscle</T><Choices wrap label="Main muscle" value={muscle} onChange={setMuscle} options={MUSCLES.map((m) => ({ key: m, label: m }))} /></View>
        {kind !== 'cardio' ? <View><T v="smallStrong">Equipment</T><Choices wrap label="Equipment" value={equipment} onChange={setEquipment} options={EQUIPMENT.map((m) => ({ key: m, label: m }))} /></View> : null}
      </View>
    </Screen>
  );
}
