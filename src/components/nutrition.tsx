import { Pressable, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { targetFor, type NutritionTargets } from '../domain/goals';
import { formatAmount, LABEL_ORDER, NUTRIENTS, type NutrientKey, type Nutrients } from '../domain/nutrients';
import { formatCount } from '../domain/units';
import { useTheme } from '../theme';
import { Card, Meter, T } from './ui';

const MACROS = [{ key: 'protein', label: 'Protein' }, { key: 'carbs', label: 'Carbs' }, { key: 'fat', label: 'Fat' }] as const;

const goalKcal = (targets: NutritionTargets) => targetFor('kcal', targets) ?? 2000;

function CalorieRing({ eaten, goal }: { eaten: number; goal: number }) {
  const t = useTheme();
  const size = 144, width = 14, r = (size - width) / 2, around = 2 * Math.PI * r;
  const left = Math.round(goal) - Math.round(eaten);
  const fraction = Math.min(1, goal > 0 ? eaten / goal : 0);
  return (
    <View accessible accessibilityLabel={`${formatCount(Math.abs(left))} calories ${left >= 0 ? 'left' : 'over'}, ${formatCount(eaten)} of ${formatCount(goal)} eaten`} style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={t.line} strokeWidth={width} fill="none" />
        {fraction > 0 ? (
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={t.accent} strokeWidth={width} strokeLinecap="round" fill="none"
            strokeDasharray={`${Math.max(0.1, around * fraction)} ${around}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        ) : null}
      </Svg>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <T v="title" maxFontSizeMultiplier={1.1} style={{ fontSize: 33, lineHeight: 37, letterSpacing: -1 }}>{formatCount(Math.abs(left))}</T>
        <T v="small" tone="soft" maxFontSizeMultiplier={1.1}>calories {left >= 0 ? 'left' : 'over'}</T>
      </View>
    </View>
  );
}

/** Calories and macros for the Today screen. */
export function DayCard({ totals, targets }: { totals: Nutrients; targets: NutritionTargets }) {
  const t = useTheme();
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 4 }}>
      <CalorieRing eaten={totals.kcal ?? 0} goal={goalKcal(targets)} />
      <View style={{ flex: 1, gap: 13 }}>
        {MACROS.map((m) => {
          const eaten = totals[m.key] ?? 0, goal = targetFor(m.key, targets) ?? 0;
          return (
            <View key={m.key} accessible>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 5 }}>
                <T v="smallStrong">{m.label}</T>
                <T v="small" tone="soft">{Math.round(eaten)} / {Math.round(goal)} g</T>
              </View>
              <Meter fraction={goal ? eaten / goal : 0} color={t[m.key]} />
            </View>
          );
        })}
      </View>
    </Card>
  );
}

/** The same numbers in one line, above the food log. Opens the full nutrient list. */
export function DayStrip({ totals, targets, onPress }: { totals: Nutrients; targets: NutritionTargets; onPress: () => void }) {
  const t = useTheme();
  const goal = goalKcal(targets), eaten = totals.kcal ?? 0, left = Math.round(goal) - Math.round(eaten);
  const cells = [
    { name: left >= 0 ? 'Left' : 'Over', text: `${formatCount(Math.abs(left))} cal`, fraction: eaten / goal, color: t.accent },
    ...MACROS.map((m) => {
      const g = targetFor(m.key, targets) ?? 0, v = totals[m.key] ?? 0;
      return { name: m.label, text: `${Math.round(v)} / ${Math.round(g)}`, fraction: g ? v / g : 0, color: t[m.key] };
    }),
  ];
  return (
    <Pressable accessibilityRole="button" accessibilityHint="Shows vitamins, minerals and every other nutrient" onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', gap: 14, paddingHorizontal: 6, paddingVertical: 4, opacity: pressed ? 0.6 : 1 })}>
      {cells.map((c) => (
        <View key={c.name} style={{ flex: 1 }}>
          <T v="small" tone="soft" maxFontSizeMultiplier={1.3}>{c.name}</T>
          <T v="smallStrong" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={{ marginBottom: 4 }}>{c.text}</T>
          <Meter fraction={c.fraction} color={c.color} height={6} />
        </View>
      ))}
    </Pressable>
  );
}

const PRIMARY: NutrientKey[] = ['fat', 'cholesterol', 'sodium', 'carbs', 'protein'];

/** Every nutrient, in label order, scored against the user's own goals. */
export function NutritionLabel({ nutrients, targets, reported, count, hideUnknown }: {
  nutrients: Nutrients; targets: NutritionTargets;
  /** For totals over several foods: how many of `count` listed each nutrient. */
  reported?: Partial<Record<NutrientKey, number>>; count?: number; hideUnknown?: boolean;
}) {
  const t = useTheme();
  const keys = LABEL_ORDER.filter((k) => k !== 'kcal' && (!hideUnknown || nutrients[k] != null));
  const color = (k: NutrientKey) => (k === 'protein' || k === 'carbs' || k === 'fat' ? t[k] : t.accent);
  const row = (k: NutrientKey) => {
    const meta = NUTRIENTS[k];
    const value = nutrients[k];
    const target = targetFor(k, targets);
    const known = reported?.[k] ?? 0;
    const partial = count != null && count > 0 && known < count;
    const pct = value != null && target ? Math.round((value / target) * 100) : null;
    const over = meta.kind === 'limit' && pct != null && pct > 100;
    const showBar = count != null && target != null && value != null && meta.kind !== 'info';
    return (
      <View key={k} accessible style={{ paddingVertical: 7, paddingLeft: meta.parent ? 16 : 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <T v={PRIMARY.includes(k) ? 'strong' : 'body'} style={{ flex: 1 }}>
            {meta.label} <T tone="soft">{value == null ? '' : formatAmount(value, meta.unit)}</T>
          </T>
          {value == null ? <T v="small" tone="soft">Not listed</T>
            : pct != null ? <T v="strong" tone={over ? 'bad' : 'ink'} tabular>{over ? `${pct}%, over limit` : `${pct}%`}</T> : null}
        </View>
        {partial && known > 0 ? <T v="small" tone="soft">From {known} of {count} foods</T> : null}
        {showBar ? <Meter fraction={(pct ?? 0) / 100} color={over ? t.bad : color(k)} height={6} style={{ marginTop: 6 }} /> : null}
      </View>
    );
  };
  const group = (g: 'macro' | 'mineral' | 'vitamin') => keys.filter((k) => NUTRIENTS[k].group === g);
  const kcalGoal = targetFor('kcal', targets);
  return (
    <>
      <Card>
        <View accessible style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <T v="heading">Calories</T>
          <T v="title">{nutrients.kcal == null ? '–' : formatCount(nutrients.kcal)}</T>
        </View>
        <T v="small" tone="soft" style={{ marginBottom: 6 }}>{kcalGoal && nutrients.kcal != null ? `${Math.round((nutrients.kcal / kcalGoal) * 100)}% of your daily goal. Percentages below are of your goals too.` : 'Percentages are of your daily goals.'}</T>
        {group('macro').map(row)}
      </Card>
      {(['mineral', 'vitamin'] as const).map((g) => (group(g).length ? (
        <Card key={g}>
          <T v="heading" accessibilityRole="header" style={{ marginBottom: 4 }}>{g === 'mineral' ? 'Minerals' : 'Vitamins'}</T>
          {group(g).map(row)}
        </Card>
      ) : null))}
    </>
  );
}
