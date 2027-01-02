import { View, type StyleProp, type ViewStyle } from 'react-native';
import type { NutrientKey } from '../domain/nutrients';
import { formatCount, parseNumber } from '../domain/units';
import { Field, T } from './ui';

export const MACROS = ['protein', 'carbs', 'fat'] as const satisfies NutrientKey[];
type Key = 'kcal' | (typeof MACROS)[number];
type Text = Partial<Record<NutrientKey, string>>;

const bad = (s: string | undefined) => !!s?.trim() && !parseNumber(s);
/** Empty is fine: it means no goal for that one. */
export const macrosOk = (text: Text) => !(['kcal', ...MACROS] as Key[]).some((k) => bad(text[k]));

/** Calorie and macro goals to type in, with what the macros add up to. */
export function MacroFields({ text, onChange, checked, style }: { text: Text; onChange: (k: Key, v: string) => void; checked: boolean; style?: StyleProp<ViewStyle> }) {
  const num = (k: Key) => parseNumber(text[k] ?? '');
  const sum = 4 * (num('protein') ?? 0) + 4 * (num('carbs') ?? 0) + 9 * (num('fat') ?? 0);
  const kcal = num('kcal') ?? 0;
  const off = kcal > 0 && Math.abs(sum - kcal) > Math.max(50, kcal * 0.05);
  return (
    <View style={style}>
      <Field label="Calories" value={text.kcal ?? ''} onChangeText={(v) => onChange('kcal', v)} keyboardType="number-pad" suffix="cal" error={checked && bad(text.kcal) ? 'Enter a number, or leave it empty.' : null} />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        {MACROS.map((k) => <Field key={k} style={{ flex: 1 }} label={k === 'carbs' ? 'Carbs' : k === 'fat' ? 'Fat' : 'Protein'} value={text[k] ?? ''} onChangeText={(v) => onChange(k, v)} keyboardType="number-pad" suffix="g" error={checked && bad(text[k]) ? 'Not a number' : null} />)}
      </View>
      <T v="small" tone="soft" style={{ marginTop: 8 }}>
        {!MACROS.every((k) => num(k) != null) ? 'Leave any of these empty to track it without a goal.' : off ? `These macros add up to ${formatCount(sum)} calories, not ${formatCount(kcal)}.` : `Macros add up to ${formatCount(sum)} calories.`}
      </T>
    </View>
  );
}
