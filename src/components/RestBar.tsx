import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Vibration, View } from 'react-native';
import { formatDuration } from '../domain/units';
import { useTheme } from '../theme';
import { T } from './ui';

export type Rest = { endsAt: number; next: string };

/** Counts from the clock rather than by ticks, so it stays right after the app was in the background. */
export function RestBar({ rest, onAdd, onSkip }: { rest: Rest; onAdd: (seconds: number) => void; onSkip: () => void }) {
  const t = useTheme();
  const [now, setNow] = useState(Date.now());
  const alerted = useRef<number | null>(null);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(i); }, []);
  const left = (rest.endsAt - now) / 1000;
  const over = left <= 0;
  useEffect(() => {
    if (left > 0 || alerted.current === rest.endsAt) return;
    alerted.current = rest.endsAt;
    // Coming back long after the rest ended is not worth a buzz.
    if (left > -2) { Vibration.vibrate([0, 250, 150, 250]); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); }
  }, [left, rest.endsAt]);
  const button = (label: string, onPress: () => void, solid: boolean) => (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ minHeight: 48, borderRadius: 24, paddingHorizontal: 18, justifyContent: 'center', backgroundColor: solid ? t.onBar : t.barWell, opacity: pressed ? 0.7 : 1 })}>
      <T v="strong" style={{ color: solid ? '#12263A' : t.onBar }}>{label}</T>
    </Pressable>
  );
  return (
    <View style={{ minHeight: 68, borderRadius: 34, backgroundColor: t.bar, paddingLeft: 24, paddingRight: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1 }}>
        <T v="title" tone="onBar" tabular maxFontSizeMultiplier={1.1} style={{ fontSize: 26, lineHeight: 30 }}>{over ? 'Go' : formatDuration(Math.ceil(left))}</T>
        <T v="small" tone="onBarSoft" numberOfLines={1} maxFontSizeMultiplier={1.1}>{over ? rest.next : 'rest left'}</T>
      </View>
      {button('+30 s', () => onAdd(30), false)}
      {button(over ? 'Done' : 'Skip', onSkip, true)}
    </View>
  );
}
