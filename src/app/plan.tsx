import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Choices, Screen, Section, T, TextButton } from '../components/ui';
import { DAY_NAMES, describeSchedule, type Schedule } from '../domain/schedule';
import { useData } from '../lib/data';
import { useQuiet, useTheme } from '../theme';

/** When you train. Every tap saves, so leaving any way keeps it. */
export default function Plan() {
  const router = useRouter();
  const { settings, update } = useData();
  // Kept here too, so quick taps on several days build on each other instead of on the last save.
  const [schedule, setSchedule] = useState(settings.schedule);
  const change = (s: Schedule | null) => { setSchedule(s); void update({ schedule: s }); };
  const [mode, setMode] = useState<'days' | 'any'>(schedule && 'perWeek' in schedule ? 'any' : 'days');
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

  return (
    <Screen back title="Workout schedule" footer={<Button label="Done" onPress={() => router.back()} />}>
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
