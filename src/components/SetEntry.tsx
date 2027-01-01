import { useState } from 'react';
import { View } from 'react-native';
import type { ExerciseKind, SetValues } from '../domain/training';
import { formatWeight, parseNumber, toKg, type WeightUnit } from '../domain/units';
import { distanceUnit, formatDistance, toMeters } from '../lib/training';
import { BigStepper } from './BigStepper';

type Draft = { weight: string; reps: string; seconds: string; minutes: string; distance: string };
const text = (n: number | null, show: (n: number) => string = String) => (n == null ? '' : show(n));

/** The editable numbers of one set, whatever the exercise records. Starts from `from`. */
export function useSetDraft(from: SetValues, kind: ExerciseKind, unit: WeightUnit) {
  const [start] = useState<Draft>(() => ({
    weight: text(from.weightKg, (kg) => formatWeight(kg, unit)), reps: text(from.reps), seconds: text(from.seconds),
    minutes: text(from.seconds, (s) => String(+(s / 60).toFixed(1))), distance: text(from.meters, (m) => formatDistance(m, unit)),
  }));
  const [draft, setDraft] = useState(start);
  const num = (k: keyof Draft) => parseNumber(draft[k]);
  const whole = (n: number | null) => (n ? Math.round(n) : null);
  const weight = num('weight');
  const values: SetValues = {
    weightKg: kind === 'weight' ? (weight == null ? null : toKg(weight, unit)) : kind === 'bodyweight' && weight ? toKg(weight, unit) : null,
    reps: kind === 'weight' || kind === 'bodyweight' ? whole(num('reps')) : null,
    seconds: kind === 'time' ? whole(num('seconds')) : kind !== 'cardio' ? null
      // Untouched minutes keep the exact seconds that were timed, not the rounded text.
      : draft.minutes === start.minutes ? from.seconds : whole((num('minutes') ?? 0) * 60),
    meters: kind === 'cardio' && num('distance') ? toMeters(num('distance')!, unit) : null,
  };
  const problem =
    kind === 'weight' && values.weightKg == null ? 'Enter the weight first'
    : (kind === 'weight' || kind === 'bodyweight') && !values.reps ? 'Enter the reps first'
    : kind === 'time' && !values.seconds ? 'Enter the seconds first'
    : kind === 'cardio' && !values.seconds && !values.meters ? 'Enter the time or distance first' : null;
  return { draft, values, problem, clear: (k: keyof Draft) => setDraft((d) => ({ ...d, [k]: '' })), set: (k: keyof Draft) => (v: string) => setDraft((d) => ({ ...d, [k]: v })) };
}

export function SetEntry({ entry, kind, unit }: { entry: ReturnType<typeof useSetDraft>; kind: ExerciseKind; unit: WeightUnit }) {
  const { draft, set } = entry;
  const plates = unit === 'lb' ? 5 : 2.5;
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {kind === 'weight' || kind === 'bodyweight' ? (
        <>
          <BigStepper decimal label={kind === 'weight' ? `Weight, ${unit}` : `Added, ${unit}`} value={draft.weight} onChange={set('weight')} step={plates} placeholder={kind === 'weight' ? '–' : '0'} />
          <BigStepper label="Reps" value={draft.reps} onChange={set('reps')} step={1} />
        </>
      ) : kind === 'time' ? <BigStepper label="Seconds" value={draft.seconds} onChange={set('seconds')} step={5} /> : (
        <>
          <BigStepper decimal label="Minutes" value={draft.minutes} onChange={set('minutes')} step={1} />
          <BigStepper decimal label={`Distance, ${distanceUnit(unit)}`} value={draft.distance} onChange={set('distance')} step={unit === 'lb' ? 0.25 : 0.5} />
        </>
      )}
    </View>
  );
}
