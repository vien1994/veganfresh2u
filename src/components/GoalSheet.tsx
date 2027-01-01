import { useState } from 'react';
import { View } from 'react-native';
import { setExerciseGoal, type Exercise } from '../db/workouts';
import { formatWeight, parseNumber, toKg } from '../domain/units';
import { useData } from '../lib/data';
import { dataChanged } from '../lib/live';
import { Sheet } from './overlays';
import { Button, Field, T } from './ui';

/** Sets, changes or removes what someone is aiming for on one exercise. */
export function GoalSheet({ exercise: e, onClose }: { exercise: Exercise; onClose: () => void }) {
  const { db, settings: { unit } } = useData();
  const weighted = e.kind === 'weight', optionalWeight = e.kind === 'bodyweight', time = e.kind === 'time';
  const [weight, setWeight] = useState(e.goal_weight_kg != null ? formatWeight(e.goal_weight_kg, unit) : '');
  const [reps, setReps] = useState(e.goal_reps != null ? String(e.goal_reps) : weighted ? '1' : '');
  const [error, setError] = useState<string | null>(null);
  const store = (g: { weightKg: number | null; reps: number } | null) => { void setExerciseGoal(db, e.id, g).then(dataChanged); onClose(); };
  const save = () => {
    const r = Math.round(parseNumber(reps) ?? 0);
    const w = parseNumber(weight);
    if (r < 1 || (weighted && !w) || (weight.trim() && w == null)) { setError(weighted ? 'Enter a weight and at least 1 rep.' : 'Enter a number.'); return; }
    store({ weightKg: w ? toKg(w, unit) : null, reps: r });
  };
  return (
    <Sheet open onClose={onClose} title={`Goal for ${e.name}`}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {weighted || optionalWeight ? <Field style={{ flex: 1 }} label={optionalWeight ? 'Added weight' : 'Weight'} suffix={unit} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" autoFocus={weighted} /> : null}
        <Field style={{ flex: 1 }} label={time ? 'Seconds' : 'Reps'} value={reps} onChangeText={setReps} keyboardType="number-pad" autoFocus={!weighted} onSubmitEditing={save} />
      </View>
      {error ? <T v="small" tone="bad">{error}</T> : null}
      <Button label="Save goal" onPress={save} />
      {e.goal_reps != null ? <Button kind="danger" label="Remove goal" onPress={() => store(null)} /> : null}
    </Sheet>
  );
}
