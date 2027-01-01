import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { GoalSheet } from '../components/GoalSheet';
import { useOverlays } from '../components/overlays';
import { Button, Choices, Meter, Screen, Section, T, TextButton } from '../components/ui';
import { liftGoals, type Exercise } from '../db/workouts';
import { DAY_NAMES, describeSchedule, type Schedule } from '../domain/schedule';
import { useData } from '../lib/data';
import { askForExercises } from '../lib/handoff';
import { useLive } from '../lib/live';
import { describeGoalProgress } from '../lib/training';
import { useQuiet, useTheme } from '../theme';

/** When you train and what you are aiming for. Every tap saves, so leaving any way keeps it. */
export default function Plan() {
  const router = useRouter();
  const { db, settings, update } = useData();
  const { unit } = settings;
  // Kept here too, so quick taps on several days build on each other instead of on the last save.
  const [schedule, setSchedule] = useState(settings.schedule);
  const change = (s: Schedule | null) => { setSchedule(s); void update({ schedule: s }); };
  const { toast } = useOverlays();
  const [mode, setMode] = useState<'days' | 'any'>(schedule && 'perWeek' in schedule ? 'any' : 'days');
  const [editing, setEditing] = useState<Exercise | null>(null);
  const goals = useLive(() => liftGoals(db), [db]);
  const days = schedule && 'days' in schedule ? schedule.days : [];

  const toggle = (d: number) => {
    const next = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
    change(next.length ? { days: next } : null);
  };
  const pickMode = (m: 'days' | 'any') => {
    setMode(m);
    // Three set days become three a week. The other way round nobody has said which days yet.
    if (m === 'any' && days.length) change({ perWeek: days.length });
  };
  const addGoal = () => {
    const ask = askForExercises((p) => {
      const e = 'exercises' in p ? p.exercises[0] : undefined;
      if (e?.kind === 'cardio') toast('Goals work for lifts, reps and holds, not cardio');
      else if (e) setEditing(e);
    });
    router.push({ pathname: '/pick-exercise', params: { ask, one: '1' } });
  };

  return (
    <Screen back title="Schedule and goals" footer={<Button label="Done" onPress={() => router.back()} />}>
      <Section title="When do you want to train?" style={{ marginTop: 4 }}>
        <Choices label="Kind of schedule" value={mode} onChange={pickMode} options={[{ key: 'days', label: 'On set days' }, { key: 'any', label: 'Any days' }]} />
        {mode === 'days' ? <DayPicker days={days} onToggle={toggle} /> : (
          <View style={{ marginTop: 12 }}>
            <T v="smallStrong">Times a week</T>
            <Choices wrap label="Times a week" value={schedule && 'perWeek' in schedule ? schedule.perWeek : null} onChange={(n) => change({ perWeek: n })} options={[1, 2, 3, 4, 5, 6, 7].map((n) => ({ key: n, label: String(n) }))} />
          </View>
        )}
        <T v="small" tone="soft" style={{ marginTop: 10 }}>{schedule ? `${describeSchedule(schedule)}. Home shows how your week is going.` : mode === 'days' ? 'Tap the days you plan to train.' : 'Tap how many times you plan to train.'}</T>
        {schedule ? <TextButton label="Clear schedule" tone="bad" onPress={() => change(null)} style={{ alignSelf: 'flex-start' }} /> : null}
      </Section>
      <Section title="What are you aiming for?">
        {goals?.length ? (
          <View style={{ gap: 6, marginBottom: 14 }}>
            {goals.map(({ e, fraction, reached, best }) => (
              <Pressable key={e.id} accessibilityRole="button" accessibilityLabel={`${e.name}, ${describeGoalProgress(e, best, unit)}. Change goal`} onPress={() => setEditing(e)} style={({ pressed }) => ({ paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}>
                <T v="strong">{e.name}</T>
                <Meter fraction={fraction} style={{ marginVertical: 6 }} />
                <T v="small" tone={reached ? 'good' : 'soft'}>{describeGoalProgress(e, best, unit)}{reached ? ', reached' : ''}</T>
              </Pressable>
            ))}
          </View>
        ) : <T tone="soft" style={{ marginBottom: 14 }}>Pick an exercise and the weight, reps or time you want to reach, like 225 lb for 1 rep on bench press.</T>}
        <Button kind="secondary" icon="plus" label="Add a lift goal" onPress={addGoal} />
      </Section>
      {editing ? <GoalSheet key={editing.id} exercise={editing} onClose={() => setEditing(null)} /> : null}
    </Screen>
  );
}

function DayPicker({ days, onToggle }: { days: number[]; onToggle: (d: number) => void }) {
  const t = useTheme();
  const quiet = useQuiet();
  return (
    <View style={{ flexDirection: 'row', gap: 6, marginTop: 14 }}>
      {DAY_NAMES.map((name, d) => {
        const on = days.includes(d);
        return (
          <Pressable key={name} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={name} onPress={() => onToggle(d)}
            style={({ pressed }) => ({ flex: 1, minHeight: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.accent : quiet, opacity: pressed ? 0.6 : 1 })}>
            <T v="smallStrong" maxFontSizeMultiplier={1.15} style={{ color: on ? t.onAccent : t.ink }}>{name.slice(0, 2)}</T>
          </Pressable>
        );
      })}
    </View>
  );
}
