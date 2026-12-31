import { useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import type { WorkoutSet } from '../db/workouts';
import type { ExerciseKind, SetValues } from '../domain/training';
import { formatWeight, parseNumber, toKg, type WeightUnit } from '../domain/units';
import { formatDistance, toMeters } from '../lib/training';
import { font, useTheme } from '../theme';
import { Icon, T } from './ui';

export type Shown = SetValues;

function Cell({ value, placeholder, onCommit, label, done, decimal, onFocusChange }: {
  value: string; placeholder: string; onCommit: (text: string) => void; label: string; done: boolean; decimal?: boolean; onFocusChange?: (focused: boolean) => void;
}) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput value={value} placeholder={placeholder} placeholderTextColor={t.soft} onChangeText={onCommit} selectTextOnFocus keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
      accessibilityLabel={label} maxFontSizeMultiplier={1.4} returnKeyType="done"
      onFocus={() => { setFocused(true); onFocusChange?.(true); }} onBlur={() => { setFocused(false); onFocusChange?.(false); }}
      style={{ flex: 1, minWidth: 0, height: 48, borderRadius: 8, textAlign: 'center', fontSize: 18, fontFamily: font.bold, fontVariant: ['tabular-nums'], color: t.ink, padding: 0,
        backgroundColor: done && !focused ? 'transparent' : t.fill, borderWidth: 2, borderColor: focused ? t.ink : 'transparent', outlineWidth: 0 }} />
  );
}

/** Text lives here so "82." survives typing. The parsed number is saved on every keystroke. */
export function SetRow({ set, name, kind, unit, shown, exercise, onChange, onDone, onMenu, onWeightFocus }: {
  set: WorkoutSet; name: string; kind: ExerciseKind; unit: WeightUnit; shown: Shown; exercise: string;
  onChange: (s: WorkoutSet) => void; onDone: (s: WorkoutSet) => void; onMenu: () => void; onWeightFocus: (kg: number | null) => void;
}) {
  const t = useTheme();
  const textOf = (s: WorkoutSet) => ({
    weight: s.weightKg == null ? '' : formatWeight(s.weightKg, unit), reps: s.reps == null ? '' : String(s.reps),
    seconds: s.seconds == null ? '' : String(s.seconds), minutes: s.seconds == null ? '' : String(+(s.seconds / 60).toFixed(1)), distance: s.meters == null ? '' : formatDistance(s.meters, unit),
  });
  const [text, setText] = useState(() => textOf(set));
  const typed = useRef(set);
  // Ticking a set fills in the grey values from outside. Typing must not be overwritten by its own echo.
  useEffect(() => {
    const p = typed.current;
    if (p.weightKg !== set.weightKg || p.reps !== set.reps || p.seconds !== set.seconds || p.meters !== set.meters) setText(textOf(set));
    typed.current = set;
  });
  const edit = (field: keyof typeof text, value: string, patch: (n: number | null) => Partial<WorkoutSet>) => {
    setText((o) => ({ ...o, [field]: value }));
    const next = { ...set, ...patch(parseNumber(value)) };
    typed.current = next;
    onChange(next);
    if (field === 'weight') onWeightFocus(next.weightKg ?? shown.weightKg);
  };
  const whole = (n: number | null) => (n == null ? null : Math.round(n));
  const id = `${exercise}, ${set.warmup ? 'warm-up' : `set ${name}`}`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${id}: options`} onPress={onMenu} style={{ width: 44, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: t.line, alignItems: 'center', justifyContent: 'center' }}>
          <T v="strong" tone={set.warmup ? 'soft' : 'ink'} maxFontSizeMultiplier={1.2}>{name}</T>
        </View>
      </Pressable>
      {kind === 'weight' || kind === 'bodyweight' ? (
        <>
          <Cell decimal done={set.done} label={`${id}, weight in ${unit}`} value={text.weight} placeholder={shown.weightKg != null ? formatWeight(shown.weightKg, unit) : kind === 'bodyweight' ? '0' : '–'}
            onCommit={(v) => edit('weight', v, (n) => ({ weightKg: n == null ? null : toKg(n, unit) }))} onFocusChange={(f) => onWeightFocus(f ? set.weightKg ?? shown.weightKg : null)} />
          <Cell done={set.done} label={`${id}, reps`} value={text.reps} placeholder={shown.reps != null ? String(shown.reps) : '–'} onCommit={(v) => edit('reps', v, (n) => ({ reps: whole(n) }))} />
        </>
      ) : kind === 'time' ? (
        <Cell done={set.done} label={`${id}, seconds`} value={text.seconds} placeholder={shown.seconds != null ? String(shown.seconds) : '–'} onCommit={(v) => edit('seconds', v, (n) => ({ seconds: whole(n) }))} />
      ) : (
        <>
          <Cell decimal done={set.done} label={`${id}, minutes`} value={text.minutes} placeholder="–" onCommit={(v) => edit('minutes', v, (n) => ({ seconds: n == null ? null : Math.round(n * 60) }))} />
          <Cell decimal done={set.done} label={`${id}, distance`} value={text.distance} placeholder="–" onCommit={(v) => edit('distance', v, (n) => ({ meters: n == null ? null : toMeters(n, unit) }))} />
        </>
      )}
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: set.done }} accessibilityLabel={`${id}: done`} onPress={() => onDone(set)}
        style={{ width: 56, height: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: set.done ? t.good : t.fill }}>
        <Icon name="check" color={set.done ? t.bg : t.soft} size={26} />
      </Pressable>
    </View>
  );
}
