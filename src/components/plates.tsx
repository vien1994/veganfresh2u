import { View } from 'react-native';
import { BAR, platesPerSide } from '../domain/training';
import { fromKg, type WeightUnit } from '../domain/units';
import { useTheme } from '../theme';
import { T } from './ui';

// Competition plate colours, with dark or light numbers for contrast.
const COLORS: Record<WeightUnit, Record<number, [plate: string, text: string]>> = {
  lb: { 45: ['#1F63D8', '#FFF'], 35: ['#E3B505', '#000'], 25: ['#1B7F3B', '#FFF'], 10: ['#D9DBDF', '#000'], 5: ['#7A7D84', '#FFF'], 2.5: ['#7A7D84', '#FFF'] },
  kg: { 25: ['#D6322B', '#FFF'], 20: ['#1F63D8', '#FFF'], 15: ['#E3B505', '#000'], 10: ['#1B7F3B', '#FFF'], 5: ['#D9DBDF', '#000'], 2.5: ['#7A7D84', '#FFF'], 1.25: ['#7A7D84', '#FFF'] },
};

/** One side of the bar, loaded for this weight, inside plate first. */
export function PlateDiagram({ weightKg, unit }: { weightKg: number; unit: WeightUnit }) {
  const t = useTheme();
  const total = fromKg(weightKg, unit);
  if (total < BAR[unit] - 0.01) return null;
  const { plates, left } = platesPerSide(weightKg, unit);
  const biggest = Object.keys(COLORS[unit]).map(Number).reduce((a, b) => Math.max(a, b));
  const text = plates.length ? `Each side: ${plates.join(' + ')}` : `Empty ${BAR[unit]} ${unit} bar`;
  return (
    <View accessible accessibilityLabel={`${text} ${unit}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 }}>
      {plates.length ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', height: 56 }}>
          <View style={{ width: 14, height: 6, backgroundColor: t.soft }} />
          <View style={{ width: 4, height: 18, backgroundColor: t.soft, marginRight: 2 }} />
          {plates.map((p, i) => {
            const [bg, fg] = COLORS[unit][p]!;
            return (
              <View key={i} style={{ width: 22, height: 26 + 30 * Math.sqrt(p / biggest), marginRight: 2, borderRadius: 4, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
                <T v="smallStrong" maxFontSizeMultiplier={1} style={{ color: fg, fontSize: 11, lineHeight: 14 }}>{p}</T>
              </View>
            );
          })}
          <View style={{ width: 16, height: 10, backgroundColor: t.soft, borderTopRightRadius: 3, borderBottomRightRadius: 3 }} />
        </View>
      ) : null}
      <T v="small" tone="soft" style={{ flex: 1 }}>{text}{left > 0 ? `, ${+(left * 2).toFixed(2)} ${unit} short` : ''}</T>
    </View>
  );
}
