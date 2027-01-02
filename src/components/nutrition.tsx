import { Pressable, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { NutritionTargets } from '../domain/goals';
import { formatAmount, LABEL_ORDER, NUTRIENTS, type NutrientKey, type Nutrients, type NutrientTotals } from '../domain/nutrients';
import { formatCount } from '../domain/units';
import { useTheme } from '../theme';
import { Card, Icon, Meter, T, TextButton } from './ui';

const MACROS = [{ key: 'protein', label: 'Protein' }, { key: 'carbs', label: 'Carbs' }, { key: 'fat', label: 'Fat' }] as const;

/** Calories left of the goal. Without a goal, calories eaten. */
function CalorieRing({ eaten, goal }: { eaten: number; goal: number | undefined }) {
  const t = useTheme();
  const size = 144, width = 14, r = (size - width) / 2, around = 2 * Math.PI * r;
  const left = goal ? Math.round(goal) - Math.round(eaten) : null;
  const fraction = goal ? Math.min(1, eaten / goal) : 0;
  const shown = formatCount(Math.abs(left ?? eaten)), word = left == null ? 'eaten' : left >= 0 ? 'left' : 'over';
  return (
    <View accessible accessibilityLabel={`${shown} calories ${word}${goal ? `, ${formatCount(eaten)} of ${formatCount(goal)} eaten` : ''}`} style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={t.line} strokeWidth={width} fill="none" />
        {fraction > 0 ? (
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={t.accent} strokeWidth={width} strokeLinecap="round" fill="none"
            strokeDasharray={`${Math.max(0.1, around * fraction)} ${around}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        ) : null}
      </Svg>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <T v="title" maxFontSizeMultiplier={1.1} style={{ fontSize: 33, lineHeight: 37, letterSpacing: -1 }}>{shown}</T>
        <T v="small" tone="soft" maxFontSizeMultiplier={1.1}>calories {word}</T>
      </View>
    </View>
  );
}

/** Calories and macros for Home. Bars only for goals somebody set. */
export function DayCard({ totals, targets }: { totals: Nutrients; targets: NutritionTargets }) {
  const t = useTheme();
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 4 }}>
      <CalorieRing eaten={totals.kcal ?? 0} goal={targets.kcal} />
      <View style={{ flex: 1, gap: 13 }}>
        {MACROS.map((m) => {
          const eaten = totals[m.key] ?? 0, goal = targets[m.key];
          return (
            <View key={m.key} accessible>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 5 }}>
                <T v="smallStrong">{m.label}</T>
                <T v="small" tone="soft">{Math.round(eaten)}{goal ? ` / ${Math.round(goal)}` : ''} g</T>
              </View>
              {goal ? <Meter fraction={eaten / goal} color={t[m.key]} /> : null}
            </View>
          );
        })}
      </View>
    </Card>
  );
}

/** The ones food labels have to list, so they usually have data, and the ones people most often ask about. */
const MAIN_MICROS: NutrientKey[] = ['sodium', 'potassium', 'calcium', 'iron', 'vitD', 'vitC', 'magnesium', 'zinc'];
const ALL_MICROS: NutrientKey[] = [...MAIN_MICROS, ...LABEL_ORDER.filter((k) => NUTRIENTS[k].group !== 'macro' && k !== 'kcal' && !MAIN_MICROS.includes(k))];

const short = (n: number) => (n < 10 ? String(+n.toFixed(1)) : formatCount(n));

/** Vitamins and minerals as bars, like the macros. Says so when foods left a nutrient out, since a low bar would then mislead. */
export function MicroCard({ sum, targets, all, onToggle, onPress }: { sum: NutrientTotals; targets: NutritionTargets; all: boolean; onToggle: () => void; onPress: () => void }) {
  const t = useTheme();
  const keys = all ? ALL_MICROS : MAIN_MICROS;
  const rows = keys.map((k) => {
    const { label, unit, kind } = NUTRIENTS[k];
    const goal = targets[k] ?? 0, known = sum.reported[k] ?? 0;
    const eaten = sum.totals[k] ?? 0, unknown = sum.count > 0 && known === 0, partial = known > 0 && known < sum.count;
    const limit = kind === 'limit', over = limit && eaten > goal;
    return {
      k, unknown, partial, over, fraction: goal ? eaten / goal : 0, name: k === 'b5' ? 'Vitamin B5' : limit ? `${label}, max` : label,
      amount: unknown ? 'Not listed' : `${short(eaten)}${partial ? '+' : ''} / ${short(goal)} ${unit}`,
    };
  });
  return (
    <Card style={{ paddingBottom: 8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Vitamins and minerals today. Open all nutrients" onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <T v="heading" style={{ flex: 1 }}>Vitamins and minerals</T><Icon name="chevron-right" color={t.soft} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 }}>
          {rows.map((r) => (
            <View key={r.k} accessible accessibilityLabel={`${r.name}, ${r.amount}${r.over ? ', over the limit' : ''}`} style={{ width: '47%' }}>
              <T v="smallStrong" numberOfLines={1}>{r.name}</T>
              <Meter fraction={r.fraction} color={r.over ? t.bad : t.accent} style={{ marginTop: 5, marginBottom: 4, opacity: r.unknown ? 0.5 : 1 }} />
              <T v="small" tone={r.over ? 'bad' : 'soft'} numberOfLines={1}>{r.amount}</T>
            </View>
          ))}
        </View>
        {rows.some((r) => r.partial) ? <T v="small" tone="soft" style={{ marginTop: 12 }}>+ means some foods didn’t list it, so you may have had more.</T> : null}
      </Pressable>
      <TextButton label={all ? 'Show fewer' : `Show all ${ALL_MICROS.length}`} onPress={onToggle} />
    </Card>
  );
}

/** The same numbers in one line, above the food log. Opens the full nutrient list. */
export function DayStrip({ totals, targets, onPress }: { totals: Nutrients; targets: NutritionTargets; onPress: () => void }) {
  const t = useTheme();
  const goal = targets.kcal, eaten = totals.kcal ?? 0, left = goal ? Math.round(goal) - Math.round(eaten) : null;
  const cells = [
    { name: left == null ? 'Eaten' : left >= 0 ? 'Left' : 'Over', text: `${formatCount(Math.abs(left ?? eaten))} cal`, fraction: goal ? eaten / goal : null, color: t.accent },
    ...MACROS.map((m) => {
      const g = targets[m.key], v = totals[m.key] ?? 0;
      return { name: m.label, text: g ? `${Math.round(v)} / ${Math.round(g)}` : `${Math.round(v)} g`, fraction: g ? v / g : null, color: t[m.key] };
    }),
  ];
  return (
    <Pressable accessibilityRole="button" accessibilityHint="Shows vitamins, minerals and every other nutrient" onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', gap: 14, paddingHorizontal: 6, paddingVertical: 4, opacity: pressed ? 0.6 : 1 })}>
      {cells.map((c) => (
        <View key={c.name} style={{ flex: 1 }}>
          <T v="small" tone="soft" maxFontSizeMultiplier={1.3}>{c.name}</T>
          <T v="smallStrong" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={{ marginBottom: 4 }}>{c.text}</T>
          {c.fraction == null ? null : <Meter fraction={c.fraction} color={c.color} height={6} />}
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
    const target = targets[k];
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
  const kcalGoal = targets.kcal;
  return (
    <>
      <Card>
        <View accessible style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <T v="heading">Calories</T>
          <T v="title">{nutrients.kcal == null ? '–' : formatCount(nutrients.kcal)}</T>
        </View>
        <T v="small" tone="soft" style={{ marginBottom: 6 }}>{kcalGoal && nutrients.kcal != null ? `${Math.round((nutrients.kcal / kcalGoal) * 100)}% of your daily goal. Percentages below are of your goals too.` : kcalGoal ? 'Percentages are of your daily goals.' : 'Percentages are of the recommended daily amounts.'}</T>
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
