import { StyleSheet, View } from 'react-native';
import { targetFor, type NutritionTargets } from '../domain/goals';
import { formatAmount, LABEL_ORDER, NUTRIENTS, type NutrientKey, type Nutrients } from '../domain/nutrients';
import { formatCount } from '../domain/units';
import { useTheme } from '../theme';
import { Rule, T } from './ui';

const MACROS = [
  { key: 'protein', label: 'Protein', kcal: 4 }, { key: 'carbs', label: 'Carbs', kcal: 4 }, { key: 'fat', label: 'Fat', kcal: 9 },
] as const;

/**
 * The day's calories as plates loaded on a bar: protein, carbs and fat slide on from the left,
 * and the collar marks the goal.
 */
export function LoadedBar({ totals, goal }: { totals: Nutrients; goal: number }) {
  const t = useTheme();
  const eaten = totals.kcal ?? 0;
  const parts = MACROS.map((m) => ({ ...m, energy: (totals[m.key] ?? 0) * m.kcal }));
  const energy = parts.reduce((s, p) => s + p.energy, 0);
  // Plates share out the logged calories, so their total width matches the number shown.
  const scale = Math.max(goal, eaten) * 1.04 || 1;
  const width = (kcal: number) => (energy > 0 ? (kcal / energy) * (eaten / scale) * 100 : 0);
  return (
    <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: Math.round(goal), now: Math.round(eaten) }} accessibilityLabel="Calories against goal"
      style={{ height: 48, justifyContent: 'center' }}>
      <View style={{ position: 'absolute', left: 0, right: 0, height: 6, borderRadius: 3, backgroundColor: t.line }} />
      <View style={{ flexDirection: 'row', height: 40, alignItems: 'center' }}>
        {parts.map((p) => (p.energy > 0 ? (
          <View key={p.key} style={{ width: `${width(p.energy)}%`, height: '100%', paddingRight: 2 }}>
            <View style={{ flex: 1, backgroundColor: t[p.key], borderRadius: 4 }} />
          </View>
        ) : null))}
      </View>
      <View style={{ position: 'absolute', left: `${(goal / scale) * 100}%`, width: 4, marginLeft: -2, height: 48, borderRadius: 2, backgroundColor: t.ink }} />
    </View>
  );
}

export function DaySummary({ totals, targets }: { totals: Nutrients; targets: NutritionTargets }) {
  const t = useTheme();
  const goal = targetFor('kcal', targets) ?? 2000;
  const eaten = totals.kcal ?? 0;
  const left = Math.round(goal) - Math.round(eaten);
  return (
    <View style={{ gap: 12 }}>
      <View accessible style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 10 }}>
        <T v="hero">{formatCount(Math.abs(left))}</T>
        <View>
          <T v="heading">{left >= 0 ? 'calories left' : 'calories over'}</T>
          <T v="small" tone="soft">{formatCount(eaten)} of {formatCount(goal)} eaten</T>
        </View>
      </View>
      <LoadedBar totals={totals} goal={goal} />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {MACROS.map((m) => (
          <View key={m.key} accessible style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: t[m.key] }} />
              <T v="smallStrong">{m.label}</T>
            </View>
            <T v="heading">{Math.round(totals[m.key] ?? 0)}<T v="small" tone="soft"> / {Math.round(targetFor(m.key, targets) ?? 0)} g</T></T>
          </View>
        ))}
      </View>
    </View>
  );
}

const PRIMARY: NutrientKey[] = ['fat', 'cholesterol', 'sodium', 'carbs', 'protein'];

/** A Nutrition Facts panel scored against the user's own goals. */
export function NutritionLabel({ nutrients, targets, reported, count, hideUnknown }: {
  nutrients: Nutrients; targets: NutritionTargets;
  /** For totals over several foods: how many of `count` listed each nutrient. */
  reported?: Partial<Record<NutrientKey, number>>; count?: number; hideUnknown?: boolean;
}) {
  const t = useTheme();
  const keys = LABEL_ORDER.filter((k) => k !== 'kcal' && (!hideUnknown || nutrients[k] != null));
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
      <View key={k} accessible style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.line, paddingVertical: 8, paddingLeft: meta.parent ? 18 : 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <T v={PRIMARY.includes(k) ? 'strong' : 'body'} style={{ flex: 1 }}>
            {meta.label} <T tone="soft">{value == null ? '' : formatAmount(value, meta.unit)}</T>
          </T>
          {value == null ? <T v="small" tone="soft">Not listed</T>
            : pct != null ? <T v="strong" tone={over ? 'bad' : 'ink'} tabular>{over ? `${pct}%, over limit` : `${pct}%`}</T> : null}
        </View>
        {partial && known > 0 ? <T v="small" tone="soft">From {known} of {count} foods</T> : null}
        {showBar ? (
          <View style={{ height: 4, backgroundColor: t.line, borderRadius: 2, marginTop: 6, overflow: 'hidden' }}>
            <View style={{ height: 4, borderRadius: 2, width: `${Math.min(100, pct ?? 0)}%`, backgroundColor: over ? t.bad : t.ink }} />
          </View>
        ) : null}
      </View>
    );
  };
  const group = (g: 'macro' | 'mineral' | 'vitamin') => keys.filter((k) => NUTRIENTS[k].group === g);
  const kcalGoal = targetFor('kcal', targets);
  return (
    <View>
      <Rule heavy />
      <View accessible style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingVertical: 6 }}>
        <T v="title">Calories</T>
        <T v="title">{nutrients.kcal == null ? '–' : formatCount(nutrients.kcal)}</T>
      </View>
      <View style={{ height: 4, backgroundColor: t.ink }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
        <T v="small" tone="soft">{kcalGoal && nutrients.kcal != null ? `${Math.round((nutrients.kcal / kcalGoal) * 100)}% of your calorie goal` : ''}</T>
        <T v="smallStrong">% of daily goal</T>
      </View>
      <Rule />
      {group('macro').map(row)}
      {(['mineral', 'vitamin'] as const).map((g) => (group(g).length ? (
        <View key={g}>
          <Rule heavy />
          <T v="strong" accessibilityRole="header" style={{ paddingVertical: 8 }}>{g === 'mineral' ? 'Minerals' : 'Vitamins'}</T>
          <Rule />
          {group(g).map(row)}
        </View>
      ) : null))}
    </View>
  );
}
