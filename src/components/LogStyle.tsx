import { Pressable, View } from 'react-native';
import type { LogStyle } from '../db/settings';
import { OnCard, useTheme } from '../theme';
import { Sheet } from './overlays';
import { Icon, T, type IconName } from './ui';

export const LOG_STYLES: { key: LogStyle; label: string; icon: IconName; detail: string }[] = [
  { key: 'timer', label: 'Timer', icon: 'timer-outline', detail: 'Start the set, lift, then tap how many you got. Rest starts by itself.' },
  { key: 'log', label: 'Just log', icon: 'pencil-outline', detail: 'No timers and no targets. Type what you did, now or afterwards.' },
  { key: 'targets', label: 'Targets', icon: 'bullseye-arrow', detail: 'Suggests weight, reps and sets from your last sessions.' },
];
export const styleOf = (s: LogStyle | null) => LOG_STYLES.find((x) => x.key === s);

export function LogStyleOptions({ value, onPick }: { value: LogStyle | null; onPick: (s: LogStyle) => void }) {
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="How you log" style={{ gap: 10 }}>
      {LOG_STYLES.map((s) => {
        const on = s.key === value;
        return (
          <Pressable key={s.key} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${s.label}. ${s.detail}`} onPress={() => onPick(s.key)}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 22, borderWidth: 2, borderColor: on ? t.accentInk : 'transparent', backgroundColor: on ? t.accentWell : t.well, opacity: pressed ? 0.7 : 1 })}>
            <Icon name={s.icon} size={26} color={on ? t.accentInk : t.ink} />
            <View style={{ flex: 1 }}><T v="strong">{s.label}</T><T v="small" tone="soft">{s.detail}</T></View>
            {on ? <Icon name="check" size={22} color={t.accentInk} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function LogStyleSheet({ open, onClose, value, onPick }: { open: boolean; onClose: () => void; value: LogStyle | null; onPick: (s: LogStyle) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="How do you want to log?">
      <LogStyleOptions value={value} onPick={onPick} />
      <T v="small" tone="soft">You can switch any time, even in the middle of a workout.</T>
    </Sheet>
  );
}

/** A small pill that shows a setting and opens it. */
export function Pill({ icon, label, hint, onPress }: { icon: IconName; label: string; hint: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <OnCard.Provider value={false}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${hint}: ${label}. Change`} hitSlop={4} onPress={onPress}
        style={({ pressed }) => ({ minHeight: 42, borderRadius: 21, paddingLeft: 13, paddingRight: 8, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: t.card, opacity: pressed ? 0.6 : 1 })}>
        <Icon name={icon} size={18} color={t.accentInk} /><T v="smallStrong">{label}</T><Icon name="chevron-down" size={18} color={t.soft} />
      </Pressable>
    </OnCard.Provider>
  );
}
