import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExerciseList } from '../components/ExerciseList';
import { Button, Screen } from '../components/ui';
import type { Exercise } from '../db/workouts';
import { answerExercises } from '../lib/handoff';

/** Picks several exercises, or exactly one with `?single=1`. */
export default function PickExercise() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { single, title } = useLocalSearchParams<{ single?: string; title?: string }>();
  const [picks, setPicks] = useState<Exercise[]>([]);
  const done = (list: Exercise[]) => { answerExercises(list); router.back(); };
  const toggle = (e: Exercise) => {
    if (single) done([e]);
    else setPicks((p) => (p.some((x) => x.id === e.id) ? p.filter((x) => x.id !== e.id) : [...p, e]));
  };
  return (
    <Screen back title={title ?? 'Add exercises'} scroll={false}
      footer={picks.length ? <Button label={`Add ${picks.length} ${picks.length === 1 ? 'exercise' : 'exercises'}`} onPress={() => done(picks)} /> : undefined}>
      <ExerciseList title="Pick anything" picked={picks.map((e) => e.id)} onToggle={toggle} bottom={16 + (picks.length ? 0 : insets.bottom)} />
    </Screen>
  );
}
