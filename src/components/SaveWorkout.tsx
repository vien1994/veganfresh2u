import { useEffect, useState } from 'react';
import { saveRoutine, type Plan } from '../db/workouts';
import { useData } from '../lib/data';
import { dataChanged } from '../lib/live';
import { Sheet, useOverlays } from './overlays';
import { Button, Field, T } from './ui';

/** Names a workout, so its exercises can be added to another day in one go. */
export function SaveWorkout({ plan, suggestion, onClose }: { plan: Plan | null; suggestion: string; onClose: () => void }) {
  const { db } = useData();
  const { toast } = useOverlays();
  const [name, setName] = useState(suggestion);
  useEffect(() => { if (plan) setName(suggestion); }, [plan, suggestion]);
  const save = async () => {
    if (!plan || !name.trim()) return;
    await saveRoutine(db, { id: null, name: name.trim(), slots: plan.slots });
    dataChanged();
    onClose();
    toast(`${name.trim()} saved. Find it under Add exercise.`);
  };
  return (
    <Sheet open={plan != null} onClose={onClose} title="Save this workout">
      <T tone="soft">Keeps these {plan?.slots.length} exercises with their sets and rest. You can change it later.</T>
      <Field label="Name" value={name} onChangeText={setName} onSubmitEditing={() => void save()} />
      <Button label="Save workout" disabled={!name.trim()} onPress={() => void save()} />
    </Sheet>
  );
}
