import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExerciseList } from '../components/ExerciseList';
import { Button, Screen } from '../components/ui';
import { WholeWorkouts } from '../components/WholeWorkouts';
import type { Exercise } from '../db/workouts';
import { answerExercises, type Picked } from '../lib/handoff';

/** Picks exercises for whoever holds the `ask` ticket. `?whole=1` also offers saved and recent workouts, `?one=1` takes the first tap. */
export default function PickExercise() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { ask, whole, one } = useLocalSearchParams<{ ask?: string; whole?: string; one?: string }>();
  const [picks, setPicks] = useState<Exercise[]>([]);
  const done = (p: Picked) => { answerExercises(ask, p); router.back(); };
  const toggle = (e: Exercise) => (one ? done({ exercises: [e] }) : setPicks((p) => (p.some((x) => x.id === e.id) ? p.filter((x) => x.id !== e.id) : [...p, e])));
  return (
    <Screen back title={one ? 'Pick an exercise' : 'Add exercises'} scroll={false}
      footer={picks.length ? <Button label={`Add ${picks.length} ${picks.length === 1 ? 'exercise' : 'exercises'}`} onPress={() => done({ exercises: picks })} /> : undefined}>
      <ExerciseList title={whole ? 'Or pick anything' : 'Pick anything'} picked={picks.map((e) => e.id)} onToggle={toggle} bottom={16 + (picks.length ? 0 : insets.bottom)}
        header={whole ? <WholeWorkouts onPick={(plan) => done({ plan })} /> : null} />
    </Screen>
  );
}
