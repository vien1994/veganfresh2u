import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Vibration, View } from 'react-native';
import { formatDuration } from '../domain/units';
import { useTheme } from '../theme';
import { Button, T } from './ui';

export type Rest = { endsAt: number; total: number; next: string };

/** Counts from the clock rather than by ticks, so it stays right after the app was in the background. */
export function RestBar({ rest, onAdd, onSkip }: { rest: Rest; onAdd: (seconds: number) => void; onSkip: () => void }) {
  const t = useTheme();
  const [now, setNow] = useState(Date.now());
  const alerted = useRef<number | null>(null);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(i); }, []);
  const left = (rest.endsAt - now) / 1000;
  useEffect(() => {
    if (left > 0 || alerted.current === rest.endsAt) return;
    alerted.current = rest.endsAt;
    // Coming back long after the rest ended is not worth a buzz.
    if (left > -2) { Vibration.vibrate([0, 250, 150, 250]); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); }
  }, [left, rest.endsAt]);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ height: 4, borderRadius: 2, backgroundColor: t.line, overflow: 'hidden' }}>
        <View style={{ height: 4, width: `${Math.min(100, Math.max(0, (left / rest.total) * 100))}%`, backgroundColor: t.ink }} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <T v="title" tabular accessibilityLiveRegion="none">{left > 0 ? formatDuration(Math.ceil(left)) : 'Go'}</T>
          <T v="small" tone="soft" numberOfLines={1}>{left > 0 ? 'Rest, then' : 'Next:'} {rest.next}</T>
        </View>
        <Button kind="secondary" label="+30 s" onPress={() => onAdd(30)} />
        <Button label={left > 0 ? 'Skip' : 'Done'} onPress={onSkip} />
      </View>
    </View>
  );
}
