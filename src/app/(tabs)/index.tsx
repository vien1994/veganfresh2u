import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { DayCard, MicroCard } from '../../components/nutrition';
import { useOverlays } from '../../components/overlays';
import { WeekDays } from '../../components/WeekDays';
import { Button, Card, Icon, IconButton, Meter, Screen, T, TextButton } from '../../components/ui';
import { entriesBetween } from '../../db/foods';
import { bodyWeights, latestBodyWeight } from '../../db/settings';
import { exerciseSessions, liftGoals, newBests, trainedExercises, workoutsBetween } from '../../db/workouts';
import { addDays, daysBetween, longDate, relativeDayInline, weekStart } from '../../domain/dates';
import { targetFor } from '../../domain/goals';
import { NUTRIENT_KEYS, NUTRIENTS, sumNutrients } from '../../domain/nutrients';
import { nextDay, perWeek } from '../../domain/schedule';
import { topSet, trend } from '../../domain/training';
import { formatWeight, fromKg } from '../../domain/units';
import { useData } from '../../lib/data';
import { useLive } from '../../lib/live';
import { describeBest, describeChange, describeGoalProgress } from '../../lib/training';
import { useToday } from '../../lib/useToday';
import { useTheme } from '../../theme';

/** Where things stand. Nothing is logged from here: each card opens the place its numbers come from. */
export default function Home() {
  const t = useTheme();
  const router = useRouter();
  const { toast } = useOverlays();
  const { db, settings, goals, update } = useData();
  const { unit } = settings;
  const day = useToday();
  // On a narrow phone the names matter more than the small chart beside them.
  const wide = useWindowDimensions().width >= 380;

  const food = useLive(() => entriesBetween(db, addDays(day, -6), day), [db, day]);
  const training = useLive(async () => {
    const recent = await workoutsBetween(db, addDays(day, -60), day);
    const lifts = await Promise.all((await trainedExercises(db)).filter((e) => e.kind === 'weight').slice(0, 12).map(async (e) => {
      const tops = (await exerciseSessions(db, e.id)).filter((s) => s.day >= addDays(day, -84)).map((s) => topSet(s.sets)).filter((s) => s?.weightKg != null).map((s) => s!).reverse();
      return { e, tops };
    }));
    return {
      week: recent.filter((w) => w.day >= weekStart(day)), bests: await newBests(db, weekStart(day)), goals: await liftGoals(db), last: recent[0] ?? null,
      // The lifts trained most often say more than whichever came last.
      lifts: lifts.filter((l) => l.tops.length > 1).sort((a, b) => b.tops.length - a.tops.length).slice(0, 4),
    };
  }, [db, day]);
  const weights = useLive(async () => ({ latest: await latestBodyWeight(db), recent: await bodyWeights(db, addDays(day, -20)) }), [db, day]);

  const todays = sumNutrients((food ?? []).filter((e) => e.day === day).map((e) => e.nutrients));
  const low = lowNutrients();
  const { schedule } = settings;
  const goal = schedule && perWeek(schedule);
  const week = training?.week ?? [];
  const trainedDays = week.map((w) => w.day);
  const next = schedule && nextDay(schedule, day, trainedDays);
  const weekSets = week.reduce((n, w) => n + w.sets, 0), bests = training?.bests ?? 0;

  /** Lowest vitamins and minerals this week. Skips those most foods did not list: a low total there means nothing. */
  function lowNutrients() {
    const days = new Set(food?.map((e) => e.day)).size;
    if (!food || days < 3) return [];
    const { totals, reported, count } = sumNutrients(food.map((e) => e.nutrients));
    return NUTRIENT_KEYS.filter((k) => NUTRIENTS[k].kind === 'reach' && (NUTRIENTS[k].group !== 'macro' || k === 'fiber') && (reported[k] ?? 0) / count >= 0.7)
      .map((k) => ({ key: k, pct: Math.round((((totals[k] ?? 0) / days) / (targetFor(k, goals) ?? 1)) * 100) }))
      .filter((n) => n.pct < 80).sort((a, b) => a.pct - b.pct).slice(0, 2);
  }

  const recent = weights?.recent ?? [];
  const line = trend(recent.map((w) => ({ day: daysBetween(day, w.day), value: w.kg })));
  const change = line.length >= 4 ? fromKg(line[line.length - 1]! - line[0]!, settings.unit) : null;

  return (
    <Screen tab title="Home" subtitle={longDate(day)} right={<IconButton round icon="tune-variant" label="Settings" onPress={() => router.push('/settings')} />}>
      <Stat label="Calories and macros today. Open food" onPress={() => router.navigate({ pathname: '/food', params: { day, at: Date.now() } })}>
        <DayCard totals={todays.totals} targets={goals} />
      </Stat>
      {!settings.goalsSet ? <TextButton label="These are starter goals. Work out yours" onPress={() => router.push('/body')} style={{ paddingHorizontal: 8, marginBottom: -8 }} /> : null}

      {!schedule && settings.planPrompt ? (
        <Card style={{ gap: 6, paddingBottom: 10 }}>
          <T v="heading" accessibilityRole="header">Set your workout schedule and goals</T>
          <T tone="soft">Pick the days you want to train and the weights you’re aiming for. Your progress shows up here.</T>
          <Button icon="calendar-check-outline" label="Set it up" onPress={() => router.push('/plan')} style={{ marginTop: 10 }} />
          <TextButton label="Not now" onPress={() => { void update({ planPrompt: false }); toast('It’s in Settings when you want it'); }} style={{ alignSelf: 'center', paddingHorizontal: 20 }} />
        </Card>
      ) : null}

      <MicroCard sum={todays} targets={goals} all={settings.allMicros} onToggle={() => void update({ allMicros: !settings.allMicros })} onPress={() => router.push({ pathname: '/nutrients', params: { day, span: 'day' } })} />

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: schedule ? 4 : 10 }}>
          <T v="heading" accessibilityRole="header">This week</T>
          {schedule ? <TextButton label="Edit schedule" onPress={() => router.push('/plan')} /> : null}
        </View>
        <Stat label={`${goal ? `${week.length} of ${goal}` : week.length} workouts this week, ${weekSets} sets, ${bests} exercises with a new best. Open training progress`} onPress={() => router.navigate({ pathname: '/progress', params: { tab: 'training', at: Date.now() } })}>
          <View style={{ gap: 14 }}>
            {schedule && 'days' in schedule ? <WeekDays days={schedule.days} today={day} trained={trainedDays} />
              : goal ? <View style={{ flexDirection: 'row', gap: 8 }}>{Array.from({ length: Math.max(goal, week.length) }, (_, i) => <View key={i} style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: i < week.length ? t.accent : t.line }} />)}</View> : null}
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {[[goal ? `${week.length} of ${goal}` : String(week.length), !goal && week.length === 1 ? 'Workout' : 'Workouts'], [String(weekSets), 'Sets'], [String(bests), bests === 1 ? 'New best' : 'New bests']].map(([value, name]) => (
                <View key={name} style={{ flex: 1 }}><T v="heading" numberOfLines={1}>{value}</T><T v="small" tone="soft">{name}</T></View>
              ))}
            </View>
            {training && (next || training.last) ? (
              <T v="small" tone="soft">{[next ? `Next workout: ${relativeDayInline(next, day)}.` : '', training.last ? `Last trained ${relativeDayInline(training.last.day, day)}: ${training.last.name}.` : ''].filter(Boolean).join(' ')}</T>
            ) : null}
          </View>
        </Stat>
      </Card>

      {training?.goals.length ? (
        <Card style={{ gap: 14 }}>
          <T v="heading" accessibilityRole="header">Lift goals</T>
          {training.goals.slice(0, 4).map(({ e, fraction, reached, best }) => (
            <Stat key={e.id} label={`${e.name}, ${describeGoalProgress(e, best, unit)}${reached ? ', reached' : ''}`} onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: e.id } })}>
              <T v="smallStrong">{e.name}</T>
              <Meter fraction={fraction} color={reached ? t.good : t.accent} style={{ marginTop: 5, marginBottom: 4 }} />
              <T v="small" tone={reached ? 'good' : 'soft'}>{describeGoalProgress(e, best, unit)}{reached ? ', reached' : ''}</T>
            </Stat>
          ))}
        </Card>
      ) : null}

      {training?.lifts.length ? (
        <Card style={{ paddingVertical: 12 }}>
          <View style={{ paddingVertical: 6 }}><T v="heading" accessibilityRole="header">Heaviest sets</T><T v="small" tone="soft">Latest session, and the change over 12 weeks</T></View>
          {training.lifts.map(({ e, tops }) => {
            const last = tops[tops.length - 1]!, now = describeBest([last], 'weight', unit);
            const change = describeChange(tops[0]!, last, unit);
            return (
              <Pressable key={e.id} accessibilityRole="button" accessibilityLabel={`${e.name}, ${now}, ${change.text}`} onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: e.id } })}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, opacity: pressed ? 0.6 : 1 })}>
                <View style={{ flex: 1 }}><T v="strong" numberOfLines={1}>{e.name}</T><T v="small" tone={change.up ? 'good' : 'soft'}>{change.text}</T></View>
                {wide ? <Sparkline values={tops.map((s) => s.weightKg!)} color={t.accentInk} /> : null}
                <T v="strong" tabular style={{ minWidth: 84, textAlign: 'right' }}>{now}</T>
              </Pressable>
            );
          })}
        </Card>
      ) : null}

      <Stat label="Body weight. Open its progress" onPress={() => router.navigate({ pathname: '/progress', params: { tab: 'body', at: Date.now() } })}>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 }}>
          <View style={{ flex: 1 }}>
            <T v="heading">{weights?.latest ? `${formatWeight(weights.latest.kg, unit, 1)} ${unit}` : 'Body weight'}</T>
            <T v="small" tone="soft">
              {!weights?.latest ? 'No weigh-ins yet' : change == null ? `Weighed ${relativeDayInline(weights.latest.day, day)}` : Math.abs(change) < 0.1 ? 'Steady for 3 weeks' : `${change < 0 ? 'Down' : 'Up'} ${Math.abs(change).toFixed(1)} in 3 weeks`}
            </T>
          </View>
          {line.length >= 4 ? <Sparkline values={line} color={t.accentInk} /> : <Icon name="chevron-right" color={t.soft} />}
        </Card>
      </Stat>

      {low.length ? (
        <Stat label="Nutrients low this week. Open nutrients" onPress={() => router.push({ pathname: '/nutrients', params: { day, span: 'week' } })}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 }}>
            <View style={{ flex: 1 }}>
              <T v="strong">Low this week</T>
              <T v="small" tone="soft">{low.map((n, i) => `${i ? midSentence(NUTRIENTS[n.key].label) : NUTRIENTS[n.key].label} ${n.pct}%`).join(', ')} of goal</T>
            </View>
            <Icon name="chevron-right" color={t.soft} />
          </Card>
        </Stat>
      ) : null}
    </Screen>
  );
}

function Stat({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>{children}</Pressable>;
}

/** "Vitamin B12" becomes "vitamin B12". */
const midSentence = (s: string) => s[0]!.toLowerCase() + s.slice(1);

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const w = 76, h = 36, pad = 3;
  const lo = Math.min(...values), span = Math.max(...values) - lo || 1;
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${pad + (i / (values.length - 1)) * (w - 2 * pad)},${pad + (1 - (v - lo) / span) * (h - 2 * pad)}`).join(' ');
  return <Svg width={w} height={h} accessibilityElementsHidden importantForAccessibility="no"><Path d={d} stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>;
}
