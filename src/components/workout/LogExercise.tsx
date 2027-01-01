import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, View, type TextInput } from 'react-native';
import type { WorkoutExercise, WorkoutSet } from '../../db/workouts';
import type { ExerciseKind, SetValues } from '../../domain/training';
import type { WeightUnit } from '../../domain/units';
import { distanceUnit } from '../../lib/training';
import { noteFor, startWeight, suggestedReps, type Past } from '../../lib/workoutPlan';
import { font, useTheme } from '../../theme';
import { useSetDraft } from '../SetEntry';
import { Field, Icon, IconButton, T } from '../ui';
import { ExerciseCard } from './parts';

type Key = 'weight' | 'reps' | 'seconds' | 'minutes' | 'distance';
const columns = (kind: ExerciseKind, unit: WeightUnit): [Key, string][] =>
  kind === 'weight' ? [['weight', `Weight, ${unit}`], ['reps', 'Reps']]
  : kind === 'bodyweight' ? [['weight', `Added, ${unit}`], ['reps', 'Reps']]
  : kind === 'time' ? [['seconds', 'Seconds']]
  : [['minutes', 'Minutes'], ['distance', `Distance, ${distanceUnit(unit)}`]];

/**
 * An exercise in the log. Open, it has one line to type a set into. Saving keeps the weight, empties the rest and keeps the keyboard up,
 * so a whole exercise is: 9, done, 8, done, 7, done.
 */
export function LogExercise(p: Props) {
  const { x, past, unit, suggest, open } = p;
  return (
    <ExerciseCard x={x} unit={unit} before={past.records} note={noteFor(x, past, unit, suggest)} good={suggest && past.plan.action === 'add-weight'} onMenu={p.onMenu} onEdit={p.onEdit} onAdd={open ? undefined : p.onOpen}>
      {open ? <Entry {...p} /> : null}
    </ExerciseCard>
  );
}

type Props = {
  x: WorkoutExercise; past: Past; unit: WeightUnit; suggest: boolean; open: boolean; focus: boolean; onOpen: () => void; onLog: (v: SetValues, warmup: boolean) => void; onProblem: (text: string) => void; onMenu: () => void; onEdit: (s: WorkoutSet) => void;
};

function Entry({ x, past, unit, suggest, focus, onLog, onProblem }: Props) {
  const t = useTheme();
  const { kind, name } = x.exercise;
  const entry = useSetDraft({ weightKg: startWeight(x, past, suggest), reps: null, seconds: null, meters: null }, kind, unit);
  const [warmup, setWarmup] = useState(false);
  const fields = columns(kind, unit);
  const aim = suggestedReps(x, past, suggest);
  const last = useRef<ComponentRef<typeof TextInput>>(null);
  const add = () => {
    if (entry.problem) { onProblem(entry.problem); return; }
    onLog(entry.values, warmup);
    for (const [k] of fields) if (k !== 'weight') entry.clear(k);
    setWarmup(false);
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
      {kind === 'weight' ? (
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: warmup }} accessibilityLabel={`${name}, warm-up`} onPress={() => setWarmup(!warmup)} style={{ width: 52, alignItems: 'center' }}>
          <T v="small" tone="soft" maxFontSizeMultiplier={1.1} style={{ fontSize: 12, marginBottom: 4 }} numberOfLines={1}>Warm-up</T>
          <View style={{ width: 48, height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: warmup ? t.accentWell : 'transparent' }}>
            <Icon name="fire" color={warmup ? t.accentInk : t.soft} />
          </View>
        </Pressable>
      ) : null}
      {fields.map(([k, label], i) => (
        <View key={k} style={{ flex: 1 }}>
          <T v="small" tone="soft" style={{ textAlign: 'center', marginBottom: 4 }} numberOfLines={1}>{label}</T>
          <Field ref={i === fields.length - 1 ? last : undefined} value={entry.draft[k]} onChangeText={entry.set(k)} selectTextOnFocus autoFocus={focus && i === fields.length - 1} placeholder={kind === 'bodyweight' && k === 'weight' ? '0' : k === 'reps' && aim ? String(aim) : '–'} accessibilityLabel={`${name}, ${label}`}
            keyboardType={k === 'reps' || k === 'seconds' ? 'number-pad' : 'decimal-pad'} submitBehavior="submit" blurOnSubmit={false} returnKeyType={i === fields.length - 1 ? 'done' : 'next'}
            onSubmitEditing={() => (i === fields.length - 1 ? add() : last.current?.focus())}
            inputStyle={{ textAlign: 'center', fontFamily: font.heavy, fontSize: 20, paddingHorizontal: 2, paddingVertical: 8 }} />
        </View>
      ))}
      <IconButton icon="plus" color={t.onAccent} label={`Add ${warmup ? 'warm-up' : 'set'} to ${name}`} onPress={add} style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: t.accent }} />
    </View>
  );
}
