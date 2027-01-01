import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useOverlays } from '../../components/overlays';
import { DayStrip } from '../../components/nutrition';
import { Card, Icon, IconButton, Loading, Screen, T, TextButton } from '../../components/ui';
import { copyEntries, deleteEntry, entriesBetween, lastMeal } from '../../db/foods';
import { addDays, longDate, relativeDay } from '../../domain/dates';
import { describeAmount, MEAL_LABEL, mealForHour, MEALS, type Meal } from '../../domain/food';
import { sumNutrients } from '../../domain/nutrients';
import { formatCount } from '../../domain/units';
import { useData } from '../../lib/data';
import { dataChanged, useLive } from '../../lib/live';
import { useToday } from '../../lib/useToday';
import { useTheme } from '../../theme';

export default function FoodDiary() {
  const t = useTheme();
  const router = useRouter();
  const { db, goals } = useData();
  const { toast } = useOverlays();
  const today = useToday();
  const params = useLocalSearchParams<{ day?: string; at?: string }>();
  const [day, setDay] = useState(params.day ?? today);
  useEffect(() => { if (params.day) setDay(params.day); }, [params.day, params.at]);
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
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, minHeight: 64 }}>
          <IconButton round icon="chevron-left" size={28} label="Previous day" onPress={() => setDay(addDays(day, -1))} />
          <View style={{ alignItems: 'center' }}>
            <T v="heading" accessibilityRole="header">{relativeDay(day, today)}</T>
            {day !== today ? <T v="small" tone="soft">{longDate(day)}</T> : null}
          </View>
          <IconButton round icon="chevron-right" size={28} label="Next day" onPress={() => setDay(addDays(day, 1))} />
        </View>
      )}
      footer={(
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/add', params: { day, meal } })}
            style={({ pressed }) => ({ flex: 1, minHeight: 56, borderRadius: 28, backgroundColor: t.card, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, opacity: pressed ? 0.6 : 1 })}>
            <Icon name="magnify" color={t.soft} /><T tone="soft">Search foods</T>
          </Pressable>
          <IconButton icon="barcode-scan" label="Scan a barcode" color={t.onAccent} onPress={() => router.push({ pathname: '/scan', params: { day, meal } })} style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: t.accent }} />
        </View>
      )}>
      <DayStrip totals={totals} targets={goals} onPress={() => router.push({ pathname: '/nutrients', params: { day } })} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 6, marginBottom: -8 }}>
        <TextButton label="See vitamins and minerals" onPress={() => router.push({ pathname: '/nutrients', params: { day } })} />
        <TextButton label="Goals" onPress={() => router.push('/goals')} />
      </View>
      {!entries ? <Loading /> : MEALS.map((m) => {
        const items = entries.filter((e) => e.meal === m);
        const kcal = items.reduce((s, e) => s + (e.nutrients.kcal ?? 0), 0);
        const last = previous?.[m] ?? [];
        return (
          <Card key={m} style={{ paddingVertical: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, gap: 10 }}>
              <T v="heading" accessibilityRole="header" style={{ flex: 1 }}>{MEAL_LABEL[m]}</T>
              {items.length ? <T v="strong" tabular>{formatCount(kcal)} cal</T> : null}
              <IconButton round="accent" icon="plus" label={`Add to ${MEAL_LABEL[m].toLowerCase()}`} onPress={() => router.push({ pathname: '/add', params: { day, meal: m } })} style={{ marginRight: -6 }} />
            </View>
            {items.map((e) => (
              <Pressable key={e.id} accessibilityRole="button" accessibilityLabel={`${e.name}, ${describeAmount(e.quantity, e.portion)}, ${formatCount(e.nutrients.kcal ?? 0)} calories. Edit`} onPress={() => router.push({ pathname: '/log', params: { entry: e.id } })}
                style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4, opacity: pressed ? 0.6 : 1 })}>
                <T style={{ flex: 1 }} numberOfLines={2}><T v="strong">{e.name}</T>  <T v="small" tone="soft">{[describeAmount(e.quantity, e.portion), e.brand].filter(Boolean).join(', ')}</T></T>
                <T tabular>{formatCount(e.nutrients.kcal ?? 0)}</T>
              </Pressable>
            ))}
            {!items.length && last.length ? (
              <TextButton style={{ marginTop: -8 }} label={`Copy ${relativeDay(last[0]!.day, day) === 'Yesterday' ? 'from the day before' : `from ${longDate(last[0]!.day)}`}: ${last.map((e) => e.name.split(',')[0]).slice(0, 3).join(', ')}${last.length > 3 ? ` and ${last.length - 3} more` : ''}`} onPress={() => void copy(m)} />
            ) : null}
          </Card>
        );
      })}
    </Screen>
  );
}
