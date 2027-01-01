import { TextInput, View } from 'react-native';
import { parseNumber } from '../domain/units';
import { font, useTheme } from '../theme';
import { IconButton, T } from './ui';

/** A number big enough to read mid-set: nudge it with a thumb, or tap it to type. */
export function BigStepper({ label, value, onChange, step, decimal, placeholder = '0' }: {
  label: string; value: string; onChange: (text: string) => void; step: number; decimal?: boolean; placeholder?: string;
}) {
  const t = useTheme();
  const nudge = (by: number) => {
    const now = parseNumber(value) ?? 0;
    // From an in-between value, go to the next multiple: 62 and + gives 65.
    const next = by > 0 ? (Math.floor(now / step + 1e-9) + 1) * step : (Math.ceil(now / step - 1e-9) - 1) * step;
    onChange(String(+Math.max(0, next).toFixed(2)));
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.well, borderRadius: 22, paddingTop: 10, paddingHorizontal: 8, paddingBottom: 8, alignItems: 'center' }}>
      <T v="small" tone="soft">{label}</T>
      <TextInput value={value} onChangeText={onChange} selectTextOnFocus keyboardType={decimal ? 'decimal-pad' : 'number-pad'} returnKeyType="done" placeholder={placeholder} placeholderTextColor={t.soft}
        accessibilityLabel={label} maxFontSizeMultiplier={1.15} selectionColor={t.accentInk}
        style={{ width: '100%', height: 56, padding: 0, textAlign: 'center', fontSize: 40, fontFamily: font.heavy, letterSpacing: -1, color: t.ink, outlineWidth: 0 }} />
      <View style={{ flexDirection: 'row', gap: 8, width: '100%' }}>
        <IconButton icon="minus" label={`${label}: less`} onPress={() => nudge(-1)} style={{ flex: 1, borderRadius: 16, backgroundColor: t.card }} />
        <IconButton icon="plus" label={`${label}: more`} onPress={() => nudge(1)} style={{ flex: 1, borderRadius: 16, backgroundColor: t.card }} />
      </View>
    </View>
  );
}
