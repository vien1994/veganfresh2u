import { Pressable, View } from 'react-native';
import type { Day } from '../domain/dates';
import { formatHours } from '../domain/health';
import { formatCount } from '../domain/units';
import { useData } from '../lib/data';
import { useDeviceDay } from '../lib/useDevices';
import { useTheme } from '../theme';
import { Card, Icon, T, type IconName } from './ui';

/** Today from the phone and watch. Not there at all until something is connected. */
export function DeviceCard({ day, onPress }: { day: Day; onPress: () => void }) {
  const t = useTheme();
  const { settings: { devices } } = useData();
  const d = useDeviceDay(day);
  const charted = !!(devices.steps || devices.sleep);
  const tiles: { icon: IconName; value: string | null; name: string }[] = [];
  if (devices.steps) tiles.push({ icon: 'shoe-print', value: d?.steps != null ? formatCount(d.steps) : null, name: 'Steps' });
  if (devices.sleep) tiles.push({ icon: 'weather-night', value: d?.sleepMs != null ? formatHours(d.sleepMs) : null, name: 'Sleep' });
  if (devices.heart) tiles.push({ icon: 'heart-outline', value: d?.heart ? `${d.heart.min}–${d.heart.max}` : null, name: 'Heart rate' });
  if (!tiles.length) return null;
  const card = (
    <Card style={{ flexDirection: 'row', gap: 12 }}>
      {tiles.map((x) => (
        <View key={x.name} accessible style={{ flex: 1, gap: 2 }}>
          <Icon name={x.icon} size={20} color={t.accentInk} />
          <T v="heading" numberOfLines={1} adjustsFontSizeToFit>{x.value ?? '–'}</T>
          <T v="small" tone="soft" numberOfLines={1}>{d && x.value == null ? `${x.name}, none yet` : x.name}</T>
        </View>
      ))}
    </Card>
  );
  return charted ? <Pressable accessibilityRole="button" accessibilityLabel={`${tiles.map((x) => `${x.name} ${x.value ?? 'none yet'}`).join(', ')}. Open charts`} onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>{card}</Pressable> : card;
}
