import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useOverlays } from '../../components/overlays';
import { DaySummary } from '../../components/nutrition';
import { Button, IconButton, Loading, Row, Rule, Screen, T, TextButton } from '../../components/ui';
import { copyEntries, deleteEntry, entriesBetween, lastMeal } from '../../db/foods';
import { addDays, longDate, relativeDay } from '../../domain/dates';
import { describeAmount, MEAL_LABEL, mealForHour, MEALS, type Meal } from '../../domain/food';
import { sumNutrients } from '../../domain/nutrients';
import { formatCount } from '../../domain/units';
import { useData } from '../../lib/data';
import { dataChanged, useLive } from '../../lib/live';
import { useToday } from '../../lib/useToday';

export default function FoodDiary() {
  const router = useRouter();
  const { db, settings } = useData();
  const { toast } = useOverlays();
  const today = useToday();
  const params = useLocalSearchParams<{ day?: string }>();
  const [day, setDay] = useState(params.day ?? today);
  useEffect(() => { if (params.day) setDay(params.day); }, [params.day]);
  useEffect(() => { setDay((d) => (d === addDays(today, -1) ? today : d)); }, [today]);

  const entries = useLive(() => entriesBetween(db, day, day), [db, day]);
  const previous = useLive(async () => {
    const found = await Promise.all(MEALS.map((m) => lastMeal(db, day, m, addDays(day, -14))));
    return Object.fromEntries(MEALS.map((m, i) => [m, found[i]!]));
  }, [db, day]);
  const { totals } = sumNutrients((entries ?? []).map((e) => e.nutrients));
  const meal = day === today ? mealForHour(new Date().getHours()) : 'breakfast';

  const copy = async (m: Meal) => {
    const from = previous?.[m] ?? [];
    const ids = await copyEntries(db, from, day, m);
    dataChanged();
    toast(`Copied ${from.length} ${from.length === 1 ? 'food' : 'foods'} to ${MEAL_LABEL[m].toLowerCase()}`, () => {
      void Promise.all(ids.map((id) => deleteEntry(db, id))).then(dataChanged);
    });
  };

  return (
    <Screen tab
      headerBelow={(
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, minHeight: 60 }}>
          <IconButton icon="chevron-left" size={30} label="Previous day" onPress={() => setDay(addDays(day, -1))} />
          <View style={{ alignItems: 'center' }}>
            <T v="heading" accessibilityRole="header">{relativeDay(day, today)}</T>
            {day !== today ? <T v="small" tone="soft">{longDate(day)}</T> : null}
          </View>
          <IconButton icon="chevron-right" size={30} label="Next day" onPress={() => setDay(addDays(day, 1))} />
        </View>
      )}
      footer={(
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button style={{ flex: 1 }} label="Scan" icon="barcode-scan" onPress={() => router.push({ pathname: '/scan', params: { day, meal } })} />
          <Button style={{ flex: 1 }} kind="secondary" label="Add food" icon="magnify" onPress={() => router.push({ pathname: '/add', params: { day, meal } })} />
        </View>
      )}>
      <DaySummary totals={totals} targets={settings.targets} />
      <TextButton label="Vitamins, minerals and the full label" onPress={() => router.push({ pathname: '/nutrients', params: { day } })} style={{ marginTop: 8 }} />
      {!entries ? <Loading /> : MEALS.map((m) => {
        const items = entries.filter((e) => e.meal === m);
        const kcal = items.reduce((s, e) => s + (e.nutrients.kcal ?? 0), 0);
        const last = previous?.[m] ?? [];
        return (
          <View key={m} style={{ marginTop: 20 }}>
            <Rule heavy />
            <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52 }}>
              <T v="heading" accessibilityRole="header" style={{ flex: 1 }}>{MEAL_LABEL[m]}</T>
              {items.length ? <T v="strong" tabular>{formatCount(kcal)} cal</T> : null}
              <IconButton icon="plus" label={`Add to ${MEAL_LABEL[m].toLowerCase()}`} onPress={() => router.push({ pathname: '/add', params: { day, meal: m } })} style={{ marginRight: -10 }} />
            </View>
            {items.map((e) => (
              <Row key={e.id} title={e.name} detail={[describeAmount(e.quantity, e.portion), e.brand].filter(Boolean).join(', ')} value={formatCount(e.nutrients.kcal ?? 0)}
                onPress={() => router.push({ pathname: '/log', params: { entry: e.id } })} />
            ))}
            {!items.length && last.length ? (
              <TextButton label={`Copy from ${relativeDay(last[0]!.day, day) === 'Yesterday' ? 'the day before' : longDate(last[0]!.day)}: ${last.map((e) => e.name.split(',')[0]).slice(0, 3).join(', ')}${last.length > 3 ? ` and ${last.length - 3} more` : ''}`} onPress={() => void copy(m)} />
            ) : null}
          </View>
        );
      })}
    </Screen>
  );
}
