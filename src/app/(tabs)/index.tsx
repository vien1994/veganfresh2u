import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { DaySummary } from '../../components/nutrition';
import { Button, IconButton, Row, Screen, Section, T, TextButton, Icon } from '../../components/ui';
import { WeighIn } from '../../components/WeighIn';
import { entriesBetween } from '../../db/foods';
import { bodyWeights, latestBodyWeight } from '../../db/settings';
import { activeWorkoutId, listRoutines, nextRoutine, workoutsBetween } from '../../db/workouts';
import { addDays, dayRange, daysBetween, longDate, relativeDayInline, weekdayLetter, weekStart } from '../../domain/dates';
import { mealForHour } from '../../domain/food';
import { targetFor } from '../../domain/goals';
import { NUTRIENT_KEYS, NUTRIENTS, sumNutrients } from '../../domain/nutrients';
import { formatWeight, fromKg } from '../../domain/units';
import { trend } from '../../domain/training';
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
  const training = useLive(async () => ({
    active: await activeWorkoutId(db), next: nextRoutine(await listRoutines(db)),
    week: await workoutsBetween(db, weekStart(day), addDays(weekStart(day), 6)),
  }), [db, day]);
  const weights = useLive(async () => ({ latest: await latestBodyWeight(db), recent: await bodyWeights(db, addDays(day, -20)) }), [db, day]);

  const todays = sumNutrients((food ?? []).filter((e) => e.day === day).map((e) => e.nutrients));
  const low = lowNutrients();
  const trained = new Set(training?.week.map((w) => w.day));
  const meal = mealForHour(new Date().getHours());

  /** Lowest vitamins and minerals this week. Skips those most foods did not list: a low total there means nothing. */
  function lowNutrients() {
    const days = new Set(food?.map((e) => e.day)).size;
    if (!food || days < 3) return [];
    const { totals, reported, count } = sumNutrients(food.map((e) => e.nutrients));
    return NUTRIENT_KEYS.filter((k) => NUTRIENTS[k].kind === 'reach' && (NUTRIENTS[k].group !== 'macro' || k === 'fiber') && (reported[k] ?? 0) / count >= 0.7)
      .map((k) => ({ key: k, pct: Math.round((((totals[k] ?? 0) / days) / (targetFor(k, settings.targets) ?? 1)) * 100) }))
      .filter((n) => n.pct < 80).sort((a, b) => a.pct - b.pct).slice(0, 3);
  }

  const recent = weights?.recent ?? [];
  const line = trend(recent.map((w) => ({ day: daysBetween(day, w.day), value: w.kg })));
  const change = line.length >= 4 ? fromKg(line[line.length - 1]! - line[0]!, settings.unit) : null;

  return (
    <Screen tab title={longDate(day)} right={<IconButton icon="cog-outline" label="Settings" onPress={() => router.push('/settings')} />}>
      <DaySummary totals={todays.totals} targets={settings.targets} />
      {!settings.goalsSet ? (
        <TextButton label="These are starter goals. Set your own" onPress={() => router.push('/goals')} />
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: settings.goalsSet ? 20 : 8 }}>
        <Button style={{ flex: 1 }} label="Scan" icon="barcode-scan" onPress={() => router.push({ pathname: '/scan', params: { day, meal } })} />
        <Button style={{ flex: 1 }} kind="secondary" label="Add food" icon="magnify" onPress={() => router.push({ pathname: '/add', params: { day, meal } })} />
      </View>

      <Section title={training ? `${training.week.length} of ${settings.workoutsPerWeek} workouts this week` : 'Workouts'}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 8 }}>
          {dayRange(weekStart(day), addDays(weekStart(day), 6)).map((d) => {
            const done = trained.has(d);
            return (
              <View key={d} accessible accessibilityLabel={`${longDate(d)}: ${done ? 'trained' : 'no workout'}`} style={{ alignItems: 'center', gap: 4 }}>
                <T v={d === day ? 'smallStrong' : 'small'} tone={d === day ? 'ink' : 'soft'}>{weekdayLetter(d)}</T>
                <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? t.good : t.fill, borderWidth: d === day ? 2 : 0, borderColor: t.ink }}>
                  {done ? <Icon name="check" size={20} color={t.bg} /> : null}
                </View>
              </View>
            );
          })}
        </View>
        {!training ? null : training.active != null ? (
          <Button label="Resume workout" icon="play" onPress={() => router.push('/workout')} />
        ) : training.next ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 4 }}>
            <View style={{ flex: 1 }}>
              <T v="strong">Next: {training.next.name}</T>
              <T v="small" tone="soft">{training.next.slots.length} exercises{training.next.lastDay ? `, last done ${relativeDayInline(training.next.lastDay, day)}` : ''}</T>
            </View>
            <Button label="Start" onPress={() => void start(training.next)} />
          </View>
        ) : <Button kind="secondary" label="Choose a program" onPress={() => router.navigate('/train')} />}
      </Section>

      <Section title="Body weight">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            {weights?.latest ? (
              <>
                <T v="heading">{formatWeight(weights.latest.kg, settings.unit, 1)} {settings.unit}</T>
                <T v="small" tone="soft">
                  {change != null ? (Math.abs(change) < 0.1 ? 'Holding steady over 3 weeks' : `${change < 0 ? 'Down' : 'Up'} ${Math.abs(change).toFixed(1)} ${settings.unit} over 3 weeks`) : `Weighed ${relativeDayInline(weights.latest.day, day)}`}
                </T>
              </>
            ) : <T tone="soft">Weigh in a few times a week to see your trend.</T>}
          </View>
          <Button kind="secondary" label="Weigh in" onPress={() => setWeighing(true)} />
        </View>
      </Section>

      {low.length ? (
        <Section title="Running low this week" action={<TextButton label="See all" onPress={() => router.push({ pathname: '/nutrients', params: { day, span: 'week' } })} />}>
          {low.map((n) => <Row key={n.key} title={NUTRIENTS[n.key].label} value={`${n.pct}% of goal`} />)}
        </Section>
      ) : null}
      <WeighIn open={weighing} onClose={() => setWeighing(false)} day={day} current={weights?.latest?.kg ?? null} />
    </Screen>
  );
}
