import { useState } from 'react';
import type { WorkoutExercise, WorkoutSet } from '../../db/workouts';
import type { SetValues } from '../../domain/training';
import type { WeightUnit } from '../../domain/units';
import { advice, nextSet, working, type Past } from '../../lib/workoutPlan';
import { PlateDiagram } from '../plates';
import { SetEntry, useSetDraft } from '../SetEntry';
import { Button } from '../ui';
import { ExerciseCard, WarmupToggle } from './parts';

/** Follows the plan: suggested numbers are filled in, and logging confirms or changes them. */
export function TargetExercise({ x, past, unit, onLog, onProblem, onMenu, onEdit }: {
  x: WorkoutExercise; past: Past; unit: WeightUnit; onLog: (v: SetValues, warmup: boolean) => void; onProblem: (text: string) => void; onMenu: () => void; onEdit: (s: WorkoutSet) => void;
}) {
  const { kind, equipment } = x.exercise;
  const entry = useSetDraft(nextSet(x, past), kind, unit);
  const [warmup, setWarmup] = useState(false);
  const number = working(x).length + 1;
  return (
    <ExerciseCard x={x} unit={unit} note={advice(x, past, unit)} good={past.plan.action === 'add-weight'} onMenu={onMenu} onEdit={onEdit}>
      <SetEntry entry={entry} kind={kind} unit={unit} />
      {equipment === 'Barbell' && entry.values.weightKg ? <PlateDiagram weightKg={entry.values.weightKg} unit={unit} /> : null}
      <Button label={warmup ? 'Log warm-up' : kind === 'cardio' ? 'Log it' : number > x.targetSets ? `Log extra set ${number}` : `Log set ${number} of ${x.targetSets}`}
        onPress={() => (entry.problem ? onProblem(entry.problem) : onLog(entry.values, warmup))} />
      {kind === 'weight' ? <WarmupToggle on={warmup} onChange={setWarmup} /> : null}
    </ExerciseCard>
  );
}
