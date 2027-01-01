import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Button, Choices, Field, Screen, Section, T } from '../components/ui';
import { addExercise, getExercise } from '../db/workouts';
import { groupOf, type Equipment, type ExerciseKind, type Muscle } from '../domain/training';
import { useData } from '../lib/data';
import { answerNewExercise } from '../lib/handoff';
import { dataChanged } from '../lib/live';

const MUSCLES: Muscle[] = ['Chest', 'Back', 'Shoulders', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Biceps', 'Triceps', 'Core', 'Cardio'];
const EQUIPMENT: Equipment[] = ['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight', 'Kettlebell'];

export default function NewExercise() {
  const router = useRouter();
  const { db } = useData();
  const params = useLocalSearchParams<{ name?: string; group?: string }>();
  // Only assume a muscle when the filter they came from leaves no doubt (Arms could be biceps or triceps).
  const inGroup = MUSCLES.filter((m) => groupOf(m) === params.group);
  const startMuscle = inGroup.length === 1 ? inGroup[0]! : null;
  const [name, setName] = useState(params.name ?? '');
  const [muscle, setMuscle] = useState<Muscle | null>(startMuscle);
  const [equipment, setEquipment] = useState<Equipment>('Dumbbell');
  const [kind, setKind] = useState<ExerciseKind>(startMuscle === 'Cardio' ? 'cardio' : 'weight');
  const [error, setError] = useState<string | null>(null);
  const [muscleMissing, setMuscleMissing] = useState(false);
  const save = async () => {
    if (!name.trim()) setError('Give it a name.');
    if (!muscle) setMuscleMissing(true);
    if (!name.trim() || !muscle) return;
    const id = await addExercise(db, { name, muscle, equipment: kind === 'cardio' ? 'Cardio' : equipment, kind });
    if (id == null) { setError('You already have an exercise with that name.'); return; }
    dataChanged();
    answerNewExercise((await getExercise(db, id))!);
    router.back();
  };
  return (
    <Screen back title="Create exercise" footer={<Button label="Save and add" onPress={() => void save()} />}>
      <Field label="Name" value={name} onChangeText={(v) => { setName(v); setError(null); }} error={error} autoFocus={!params.name} />
      <Section title="What you record">
        <Choices wrap label="What you record" value={kind} onChange={(k) => { setKind(k); if (k === 'cardio') { setMuscle('Cardio'); setMuscleMissing(false); } }} options={[{ key: 'weight', label: 'Weight and reps' }, { key: 'bodyweight', label: 'Reps, added weight optional' }, { key: 'time', label: 'Seconds held' }, { key: 'cardio', label: 'Time and distance' }]} />
      </Section>
      <Section title="Main muscle">
        <Choices wrap label="Main muscle" value={muscle} onChange={(m) => { setMuscle(m); setMuscleMissing(false); }} options={MUSCLES.map((m) => ({ key: m, label: m }))} />
        {muscleMissing ? <T v="small" tone="bad" accessibilityLiveRegion="polite">Pick the main muscle.</T> : null}
      </Section>
      {kind !== 'cardio' ? <Section title="Equipment"><Choices wrap label="Equipment" value={equipment} onChange={setEquipment} options={EQUIPMENT.map((m) => ({ key: m, label: m }))} /></Section> : null}
    </Screen>
  );
}
