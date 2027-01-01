import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { newRecord, type Records, type WorkoutExercise, type WorkoutSet } from '../../db/workouts';
import type { WeightUnit } from '../../domain/units';
import { describeSet } from '../../lib/training';
import { useTheme } from '../../theme';
import { Sheet } from '../overlays';
import { SetEntry, useSetDraft } from '../SetEntry';
import { Button, Card, Icon, IconButton, T } from '../ui';

const menuLabel = (x: WorkoutExercise) => `${x.exercise.name}: history, change or remove`;

/** The card of an exercise you can log to: name, one line about it, and the sets so far. */
export function ExerciseCard({ x, note, good, before, unit, onMenu, onEdit, onAdd, children }: {
  x: WorkoutExercise; note: string; good?: boolean; /** Records up to this day, to mark the sets that beat them. */ before: Records; unit: WeightUnit;
  onMenu: () => void; onEdit: (s: WorkoutSet) => void; /** Shows a button for another set. */ onAdd?: () => void; children?: ReactNode;
}) {
  const t = useTheme();
  const done = x.sets.filter((s) => s.done);
  return (
    <Card style={{ gap: 14, paddingHorizontal: 16 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1, paddingLeft: 4 }}>
          <T v="heading" accessibilityRole="header" style={{ fontSize: 21, lineHeight: 27 }}>{x.exercise.name}</T>
          <T v="small" tone={good ? 'good' : 'soft'}>{note}</T>
        </View>
        <IconButton round icon="dots-vertical" label={menuLabel(x)} onPress={onMenu} />
      </View>
      {done.length || onAdd ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {done.map((s) => { const record = s.warmup ? null : newRecord(x.exercise.kind, s, before); return (
            <Pressable key={s.id} accessibilityRole="button" accessibilityLabel={`${s.warmup ? 'Warm-up' : 'Set'} ${describeSet(s, x.exercise.kind, unit)}${record ? `, new record: ${record.toLowerCase()}` : ''}. Edit`} hitSlop={5} onPress={() => onEdit(s)}
              style={({ pressed }) => ({ minHeight: 38, borderRadius: 19, paddingLeft: 10, paddingRight: 13, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: s.warmup ? t.well : t.goodWell, opacity: pressed ? 0.6 : 1 })}>
              <Icon name={s.warmup ? 'fire' : record ? 'trophy' : 'check'} size={17} color={s.warmup ? t.soft : t.good} />
              <T v="smallStrong" tone={s.warmup ? 'soft' : 'ink'}>{describeSet(s, x.exercise.kind, unit)}</T>
            </Pressable>
          ); })}
          {onAdd ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Add a set of ${x.exercise.name}`} hitSlop={5} onPress={onAdd}
              style={({ pressed }) => ({ minHeight: 38, borderRadius: 19, paddingLeft: 9, paddingRight: 14, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: t.accentWell, opacity: pressed ? 0.6 : 1 })}>
              <Icon name="plus" size={18} color={t.accentInk} /><T v="smallStrong" tone="accentInk">Set</T>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {children}
    </Card>
  );
}

export function ClosedExercise({ x, detail, onOpen, onMenu }: { x: WorkoutExercise; detail: string; onOpen: () => void; onMenu: () => void }) {
  const t = useTheme();
  return (
    <Card style={{ borderRadius: 22, paddingVertical: 4, paddingRight: 6, flexDirection: 'row', alignItems: 'center' }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${x.exercise.name}, ${detail}. Open`} onPress={onOpen} style={({ pressed }) => ({ flex: 1, minHeight: 60, justifyContent: 'center', paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}>
        <T v="strong">{x.exercise.name}</T><T v="small" tone="soft" numberOfLines={2}>{detail}</T>
      </Pressable>
      <IconButton icon="dots-vertical" color={t.soft} label={menuLabel(x)} onPress={onMenu} />
    </Card>
  );
}

export function WarmupToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: on }} onPress={() => onChange(!on)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, marginVertical: -6 }}>
      <Icon name={on ? 'checkbox-marked' : 'checkbox-blank-outline'} size={22} color={on ? t.accentInk : t.soft} /><T v="small" tone="soft">This one is a warm-up</T>
    </Pressable>
  );
}

export function AddButton({ onPress }: { onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ marginTop: 12, minHeight: 54, borderRadius: 27, borderWidth: 2, borderStyle: 'dashed', borderColor: t.soft, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: pressed ? 0.6 : 1 })}>
      <Icon name="plus" size={22} /><T v="strong">Add any exercise</T>
    </Pressable>
  );
}

export function EditSet({ x, set, unit, onSave, onDelete, onClose }: { x: WorkoutExercise; set: WorkoutSet; unit: WeightUnit; onSave: (s: WorkoutSet) => void; onDelete: () => void; onClose: () => void }) {
  const { kind } = x.exercise;
  const entry = useSetDraft(set, kind, unit);
  // How long a lift took is not editable here, so it has to be carried over.
  const values = { ...entry.values, seconds: kind === 'weight' || kind === 'bodyweight' ? set.seconds : entry.values.seconds };
  return (
    <Sheet open onClose={onClose} title={set.warmup ? 'Edit warm-up' : 'Edit set'}>
      <SetEntry entry={entry} kind={kind} unit={unit} />
      {entry.problem ? <T v="small" tone="bad">{entry.problem}</T> : null}
      <Button label="Save" disabled={entry.problem != null} onPress={() => onSave({ ...set, ...values })} />
      <Button kind="secondary" label={set.warmup ? 'Count as a working set' : 'Mark as warm-up'} onPress={() => onSave({ ...set, warmup: !set.warmup })} />
      <Button kind="danger" label="Delete set" onPress={onDelete} />
    </Sheet>
  );
}
