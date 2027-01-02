import { useRouter } from 'expo-router';
import { useState } from 'react';
import type { WorkoutExercise, WorkoutSet } from '../../db/workouts';
import { formatDuration } from '../../domain/units';
import { useData } from '../../lib/data';
import type { useDayLog } from '../../lib/dayLog';
import { Sheet, useOverlays } from '../overlays';
import { Stepper } from '../Stepper';
import { Button } from '../ui';
import { EditSet } from './parts';

/** The menu of an exercise and the sheets for changing a set or the rest after it. The same in the log and the timer. */
export function useExerciseSheets(log: ReturnType<typeof useDayLog>, timer: boolean) {
  const router = useRouter();
  const { settings: { unit } } = useData();
  const { ask } = useOverlays();
  const [editing, setEditing] = useState<{ x: WorkoutExercise; set: WorkoutSet } | null>(null);
  const [resting, setResting] = useState<{ x: WorkoutExercise; seconds: number } | null>(null);

  const remove = (x: WorkoutExercise) => {
    const n = x.sets.length;
    if (!n) { void log.remove(x); return; }
    ask({ title: `Remove ${x.exercise.name}?`, message: `Its ${n === 1 ? 'set leaves' : `${n} sets leave`} your log and progress. This cannot be undone.`, actions: [{ label: 'Remove', danger: true, run: () => void log.remove(x) }] });
  };
  const menu = (x: WorkoutExercise) => ask({
    title: x.exercise.name, actions: [
      { label: 'History and goal', icon: 'chart-line', run: () => router.push({ pathname: '/exercise/[id]', params: { id: x.exercise.id } }) },
      ...(timer ? [{ label: 'Rest time', icon: 'timer-outline' as const, run: () => setResting({ x, seconds: x.restSeconds }) }] : []),
      { label: 'Remove', icon: 'trash-can-outline', danger: true, run: () => remove(x) },
    ],
  });
  const sheets = (
    <>
      {editing ? <EditSet key={editing.set.id} x={editing.x} set={editing.set} unit={unit} onClose={() => setEditing(null)}
        onSave={(s) => { setEditing(null); void log.save(s); }} onDelete={() => { setEditing(null); void log.deleteSet(editing.set); }} /> : null}
      <Sheet open={resting != null} onClose={() => setResting(null)} title={resting?.x.exercise.name ?? ''}>
        {resting ? <Stepper label="Rest" value={resting.seconds} min={0} max={600} step={15} format={formatDuration} onChange={(seconds) => setResting({ ...resting, seconds })} /> : null}
        <Button label="Save" onPress={() => { const { x, seconds } = resting!; setResting(null); void log.setRest(x, seconds); }} />
      </Sheet>
    </>
  );
  return { menu, edit: (x: WorkoutExercise, set: WorkoutSet) => setEditing({ x, set }), sheets };
}
