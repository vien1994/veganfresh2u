import { View } from 'react-native';
import { IconButton, T } from './ui';

export function Stepper({ label, value, format, onChange, min, max, step = 1 }: {
  label: string; value: number; format?: (n: number) => string; onChange: (n: number) => void; min: number; max: number; step?: number;
}) {
  const text = format ? format(value) : String(value);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52 }}>
      <T style={{ flex: 1 }}>{label}</T>
      <IconButton icon="minus" label={`${label}: less, now ${text}`} disabled={value <= min} onPress={() => onChange(Math.max(min, value - step))} round />
      <T v="strong" tabular style={{ minWidth: 72, textAlign: 'center' }}>{text}</T>
      <IconButton icon="plus" label={`${label}: more, now ${text}`} disabled={value >= max} onPress={() => onChange(Math.min(max, value + step))} round />
    </View>
  );
}
