import { View } from 'react-native';
import { addDays, weekStart, type Day } from '../domain/dates';
import { DAY_NAMES } from '../domain/schedule';
import { useTheme } from '../theme';
import { Icon, T } from './ui';

/** The week at a glance: a tick where you trained, a ring where you plan to. */
export function WeekDays({ days, today, trained }: { days: number[]; today: Day; trained: Day[] }) {
  const t = useTheme();
  const start = weekStart(today);
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {DAY_NAMES.map((name, i) => {
        const day = addDays(start, i), done = trained.includes(day), planned = days.includes(i), isToday = day === today;
        return (
          <View key={name} accessible accessibilityLabel={`${name}${isToday ? ', today' : ''}: ${done ? 'trained' : planned ? 'planned' : 'rest'}`} style={{ alignItems: 'center', gap: 5 }}>
            <T v={isToday ? 'smallStrong' : 'small'} tone={isToday ? 'accentInk' : 'soft'} maxFontSizeMultiplier={1.2}>{name.slice(0, 2)}</T>
            <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? t.accent : planned ? 'transparent' : t.well, borderWidth: planned && !done ? 2.5 : 0, borderColor: day < today ? t.line : t.accentInk }}>
              {done ? <Icon name="check" size={18} color={t.onAccent} /> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}
