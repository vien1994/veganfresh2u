import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { DayCard } from '../../components/nutrition';
import { Button, Card, Icon, IconButton, Screen, T, TextButton } from '../../components/ui';
import { WeighIn } from '../../components/WeighIn';
import { entriesBetween } from '../../db/foods';
import { bodyWeights, latestBodyWeight } from '../../db/settings';
import { activeWorkoutId, getWorkout, planFrom, workoutsBetween } from '../../db/workouts';
import { addDays, daysBetween, longDate, relativeDay, relativeDayInline, weekStart } from '../../domain/dates';
import { mealForHour } from '../../domain/food';
import { targetFor } from '../../domain/goals';
import { NUTRIENT_KEYS, NUTRIENTS, sumNutrients } from '../../domain/nutrients';
import { trend } from '../../domain/training';
import { formatWeight, fromKg } from '../../domain/units';
import { useData } from '../../lib/data';
import { useLive } from '../../lib/live';
import { useTraining } from '../../lib/training';
import { useToday } from '../../lib/useToday';
import { useTheme } from '../../theme';

export default function Today() {
  const t = useTheme();
  const router = useRouter();
  const { db, settings } = useData();
  const { start } = useTraining();
  const day = useToday();
  const [weighing, setWeighing] = useState(false);

  const food = useLive(() => entriesBetween(db, addDays(day, -6), day), [db, day]);
  const training = useLive(async () => {
    const [latest] = await workoutsBetween(db, addDays(day, -60), day);
    return {
      active: await activeWorkoutId(db), week: (await workoutsBetween(db, weekStart(day), day)).length,
      last: latest ? await getWorkout(db, latest.id) : null,
    };
  }, [db, day]);
  const weights = useLive(async () => ({ latest: await latestBodyWeight(db), recent: await bodyWeights(db, addDays(day, -20)) }), [db, day]);

  const todays = sumNutrients((food ?? []).filter((e) => e.day === day).map((e) => e.nutrients));
  const low = lowNutrients();
  const meal = mealForHour(new Date().getHours());
  const goal = settings.workoutsPerWeek;

  /** Lowest vitamins and minerals this week. Skips those most foods did not list: a low total there means nothing. */
  function lowNutrients() {
    const days = new Set(food?.map((e) => e.day)).size;
    if (!food || days < 3) return [];
    const { totals, reported, count } = sumNutrients(food.map((e) => e.nutrients));
    return NUTRIENT_KEYS.filter((k) => NUTRIENTS[k].kind === 'reach' && (NUTRIENTS[k].group !== 'macro' || k === 'fiber') && (reported[k] ?? 0) / count >= 0.7)
      .map((k) => ({ key: k, pct: Math.round((((totals[k] ?? 0) / days) / (targetFor(k, settings.targets) ?? 1)) * 100) }))
      .filter((n) => n.pct < 80).sort((a, b) => a.pct - b.pct).slice(0, 2);
  }

  const recent = weights?.recent ?? [];
  const line = trend(recent.map((w) => ({ day: daysBetween(day, w.day), value: w.kg })));
  const change = line.length >= 4 ? fromKg(line[line.length - 1]! - line[0]!, settings.unit) : null;

  return (
    <Screen tab title="Today" subtitle={longDate(day)} right={<IconButton round icon="tune-variant" label="Settings" onPress={() => router.push('/settings')} />}>
      <DayCard totals={todays.totals} targets={settings.targets} />
      {!settings.goalsSet ? <TextButton label="These are starter goals. Set your own" onPress={() => router.push('/goals')} style={{ paddingHorizontal: 8 }} /> : null}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: settings.goalsSet ? 12 : 0 }}>
        <Button style={{ flex: 1 }} label="Scan food" icon="barcode-scan" onPress={() => router.push({ pathname: '/scan', params: { day, meal } })} />
        <Button style={{ flex: 1 }} kind="secondary" label="Search" icon="magnify" onPress={() => router.push({ pathname: '/add', params: { day, meal } })} />
      </View>

      <Card style={{ gap: 14 }}>
        <View accessible style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <T v="heading">Workouts</T>
          <T v="small" tone="soft">{training ? `${training.week} of ${goal} this week` : ''}</T>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {Array.from({ length: Math.max(goal, training?.week ?? 0) }, (_, i) => <View key={i} style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: i < (training?.week ?? 0) ? t.accent : t.line }} />)}
        </View>
        {!training ? null : training.active != null ? <Button label="Resume workout" icon="play" onPress={() => router.push('/workout')} /> : (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Tile accent title="Pick exercises" detail="Build as you go" onPress={() => router.navigate('/train')} />
            {training.last ? <Tile title={`Repeat ${relativeDay(training.last.day, day)}`} detail={training.last.name} onPress={() => void start(planFrom(training.last!))} />
              : <Tile title="Browse programs" detail="If you want a plan" onPress={() => router.push('/programs')} />}
          </View>
        )}
      </Card>

      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 }}>
        <View style={{ flex: 1 }}>
          <T v="heading">{weights?.latest ? `${formatWeight(weights.latest.kg, settings.unit, 1)} ${settings.unit}` : 'Body weight'}</T>
          <T v="small" tone="soft">
            {!weights?.latest ? 'Weigh in to see your trend' : change == null ? `Weighed ${relativeDayInline(weights.latest.day, day)}` : Math.abs(change) < 0.1 ? 'Steady for 3 weeks' : `${change < 0 ? 'Down' : 'Up'} ${Math.abs(change).toFixed(1)} in 3 weeks`}
          </T>
        </View>
        {line.length >= 4 ? <Sparkline values={line} color={t.accentInk} /> : null}
        <IconButton round icon="plus" label="Weigh in" onPress={() => setWeighing(true)} />
      </Card>

      {low.length ? (
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/nutrients', params: { day, span: 'week' } })} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 }}>
            <View style={{ flex: 1 }}>
              <T v="strong">Low this week</T>
              <T v="small" tone="soft">{low.map((n, i) => `${i ? midSentence(NUTRIENTS[n.key].label) : NUTRIENTS[n.key].label} ${n.pct}%`).join(', ')} of goal</T>
            </View>
            <Icon name="chevron-right" color={t.soft} />
          </Card>
        </Pressable>
      ) : null}
      <WeighIn open={weighing} onClose={() => setWeighing(false)} day={day} current={weights?.latest?.kg ?? null} />
    </Screen>
  );
}

/** "Vitamin B12" becomes "vitamin B12". */
const midSentence = (s: string) => s[0]!.toLowerCase() + s.slice(1);

function Tile({ title, detail, accent, onPress }: { title: string; detail: string; accent?: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ flex: 1, borderRadius: 20, paddingVertical: 14, paddingHorizontal: 16, backgroundColor: accent ? t.accentWell : t.well, opacity: pressed ? 0.6 : 1 })}>
      <T v="strong" tone={accent ? 'accentInk' : 'ink'} numberOfLines={2}>{title}</T>
      <T v="small" tone="soft" numberOfLines={1}>{detail}</T>
    </Pressable>
  );
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const w = 92, h = 36, pad = 3;
  const lo = Math.min(...values), span = Math.max(...values) - lo || 1;
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${pad + (i / (values.length - 1)) * (w - 2 * pad)},${pad + (1 - (v - lo) / span) * (h - 2 * pad)}`).join(' ');
  return <Svg width={w} height={h} accessibilityElementsHidden importantForAccessibility="no"><Path d={d} stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>;
}
