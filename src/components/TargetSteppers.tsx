import type { Targets } from '../db/workouts';
import type { ExerciseKind } from '../domain/training';
import { formatDuration } from '../domain/units';
import { Stepper } from './Stepper';

/** Sets, target range and rest. The range counts reps, seconds for holds, and minutes for cardio. */
export function TargetSteppers({ kind, value, onChange }: { kind: ExerciseKind; value: Targets; onChange: (t: Targets) => void }) {
  const [unit, step, top] = kind === 'time' ? ['Seconds', 5, 600] as const : kind === 'cardio' ? ['Minutes', 5, 300] as const : ['Reps', 1, 50] as const;
  return (
    <>
      <Stepper label="Sets" value={value.sets} min={1} max={12} onChange={(sets) => onChange({ ...value, sets })} />
      <Stepper label={`${unit}, from`} value={value.repMin} min={1} max={top} step={step} onChange={(repMin) => onChange({ ...value, repMin, repMax: Math.max(repMin, value.repMax) })} />
      <Stepper label={`${unit}, up to`} value={value.repMax} min={1} max={top} step={step} onChange={(repMax) => onChange({ ...value, repMax, repMin: Math.min(repMax, value.repMin) })} />
      <Stepper label="Rest" value={value.restSeconds} min={0} max={600} step={15} format={formatDuration} onChange={(restSeconds) => onChange({ ...value, restSeconds })} />
    </>
  );
}
