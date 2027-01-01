import { useRouter } from 'expo-router';
import { useState } from 'react';
import type { Targets, WorkoutExercise, WorkoutSet } from '../../db/workouts';
import { formatDuration } from '../../domain/units';
import { useData } from '../../lib/data';
import type { useDayLog } from '../../lib/dayLog';
import { Sheet, useOverlays } from '../overlays';
import { Stepper } from '../Stepper';
import { TargetSteppers } from '../TargetSteppers';
import { Button } from '../ui';
import { EditSet } from './parts';

/** The menu of an exercise and the sheets for changing a set or its targets. The same in the log and the timer. */
export function useExerciseSheets(log: ReturnType<typeof useDayLog>, timer: boolean) {
  const router = useRouter();
  const { settings: { unit, suggest } } = useData();
  const { ask } = useOverlays();
  const [editing, setEditing] = useState<{ x: WorkoutExercise; set: WorkoutSet } | null>(null);
  const [tuning, setTuning] = useState<{ x: WorkoutExercise; value: Targets } | null>(null);

  const remove = (x: WorkoutExercise) => {
    const n = x.sets.length;
    if (!n) { void log.remove(x); return; }
    ask({ title: `Remove ${x.exercise.name}?`, message: `Its ${n === 1 ? 'set leaves' : `${n} sets leave`} your log and progress. This cannot be undone.`, actions: [{ label: 'Remove', danger: true, run: () => void log.remove(x) }] });
  };
  const menu = (x: WorkoutExercise) => ask({
    title: x.exercise.name, actions: [
      { label: 'History and goal', icon: 'chart-line', run: () => router.push({ pathname: '/exercise/[id]', params: { id: x.exercise.id } }) },
      ...(suggest || timer ? [{ label: suggest ? 'Sets, reps and rest' : 'Rest time', icon: 'tune-variant' as const, run: () => setTuning({ x, value: { sets: x.targetSets, repMin: x.repMin, repMax: x.repMax, restSeconds: x.restSeconds } }) }] : []),
      { label: 'Remove', icon: 'trash-can-outline', danger: true, run: () => remove(x) },
    ],
  });
  const sheets = (
    <>
      {editing ? <EditSet key={editing.set.id} x={editing.x} set={editing.set} unit={unit} onClose={() => setEditing(null)}
        onSave={(s) => { setEditing(null); void log.save(s); }} onDelete={() => { setEditing(null); void log.deleteSet(editing.set); }} /> : null}
      <Sheet open={tuning != null} onClose={() => setTuning(null)} title={tuning?.x.exercise.name ?? ''}>
        {!tuning ? null : suggest ? <TargetSteppers kind={tuning.x.exercise.kind} value={tuning.value} onChange={(value) => setTuning({ ...tuning, value })} />
          : <Stepper label="Rest" value={tuning.value.restSeconds} min={0} max={600} step={15} format={formatDuration} onChange={(restSeconds) => setTuning({ ...tuning, value: { ...tuning.value, restSeconds } })} />}
        <Button label="Save" onPress={() => { const { x, value } = tuning!; setTuning(null); void log.setTargets(x, value); }} />
      </Sheet>
    </>
  );
  return { menu, edit: (x: WorkoutExercise, set: WorkoutSet) => setEditing({ x, set }), sheets };
}
