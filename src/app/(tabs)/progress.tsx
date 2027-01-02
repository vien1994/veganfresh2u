import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { BarChart, LineChart, RankedBars } from '../../components/charts';
import { useOverlays } from '../../components/overlays';
import { Button, Card, Choices, IconButton, Loading, Row, Screen, Section, T, TextButton } from '../../components/ui';
import { Activity } from '../../components/Activity';
import { WeighIn } from '../../components/WeighIn';
import { entriesBetween } from '../../db/foods';
import { bodyWeights, deleteBodyWeight, setBodyWeight } from '../../db/settings';
import { exerciseSessions, setsPerMuscle, trainedExercises, workoutsBetween } from '../../db/workouts';
import { addDays, dayRange, daysBetween, longDate, relativeDay, relativeDayInline, shortDate, weekStart } from '../../domain/dates';
import { sumNutrients } from '../../domain/nutrients';
import { perWeek } from '../../domain/schedule';
import { topSet } from '../../domain/training';
import { formatCount, formatWeight, fromKg } from '../../domain/units';
import { useData } from '../../lib/data';
import { dataChanged, useLive } from '../../lib/live';
import { describeBest, describeChange } from '../../lib/training';
import { useToday } from '../../lib/useToday';

type Tab = 'training' | 'nutrition' | 'body' | 'activity';
const RANGES = [{ key: 4, label: '4 weeks' }, { key: 12, label: '12 weeks' }, { key: 52, label: '1 year' }];

export default function Progress() {
  const params = useLocalSearchParams<{ tab?: Tab; at?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab ?? 'training');
  useEffect(() => { if (params.tab) setTab(params.tab); }, [params.tab, params.at]);
  const [weeks, setWeeks] = useState(12);
  const { settings: { devices } } = useData();
  const activity = !!(devices.steps || devices.sleep);
  // Its tab goes away when both are turned off, even if it was the one showing.
  const shown = tab === 'activity' && !activity ? 'training' : tab;
  return (
    <Screen tab title="Progress" headerBelow={(
      <View style={{ paddingHorizontal: 16 }}>
        <Choices label="View" value={shown} onChange={setTab} options={[{ key: 'training', label: 'Training' }, { key: 'nutrition', label: 'Nutrition' }, { key: 'body', label: 'Body weight' }, ...(activity ? [{ key: 'activity' as const, label: devices.steps && devices.sleep ? 'Activity' : devices.steps ? 'Steps' : 'Sleep' }] : [])]} />
      </View>
    )}>
      <View style={{ marginBottom: -4 }}><Choices label="Period" value={weeks} onChange={setWeeks} options={RANGES} /></View>
      {shown === 'training' ? <Training weeks={weeks} /> : shown === 'nutrition' ? <Nutrition weeks={weeks} /> : shown === 'activity' ? <Activity weeks={weeks} /> : <Body weeks={weeks} />}
    </Screen>
  );
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

function Training({ weeks }: { weeks: number }) {
  const router = useRouter();
  const today = useToday();
  const { db, settings: { unit, schedule } } = useData();
  const goal = schedule && perWeek(schedule);
  const start = addDays(weekStart(today), -7 * (weeks - 1));
  const data = useLive(async () => {
    const exercises = await trainedExercises(db);
    const rows = await Promise.all(exercises.slice(0, 25).map(async (e) => {
      const sessions = await exerciseSessions(db, e.id);
      const inRange = sessions.filter((s) => s.day >= start);
      const now = topSet(inRange[0]?.sets ?? []), then = topSet(inRange[inRange.length - 1]?.sets ?? []);
      return { e, now: now?.weightKg ? now : null, change: now && then && inRange.length > 1 ? describeChange(then, now, unit).text.toLowerCase() : null };
    }));
    return { workouts: await workoutsBetween(db, start, today), muscles: await setsPerMuscle(db, addDays(today, -6), today), rows };
  }, [db, start, today, unit]);
  if (!data) return <Loading />;
  if (!data.rows.length) return <Empty title="No workouts yet" text="Log a few sets to see your weeks, muscles and lifts here." action="Go to Workouts" onPress={() => router.navigate('/workouts')} />;
  const bars = Array.from({ length: weeks }, (_, i) => {
    const from = addDays(start, 7 * i), to = addDays(from, 6);
    const list = data.workouts.filter((w) => w.day >= from && w.day <= to);
    const sets = list.reduce((n, w) => n + w.sets, 0);
    return { label: shortDate(from), value: list.length, detail: `Week of ${shortDate(from)}: ${plural(sets, 'set')}` };
  });
  const hit = goal ? bars.filter((b) => b.value >= goal).length : 0;
  return (
    <>
      <Card><BarChart data={bars} unit="workouts" goal={goal ? { value: goal, name: 'your goal' } : undefined} headline={plural(data.workouts.length, 'workout')} sub={goal ? `Goal met in ${hit} of ${weeks} weeks` : `In ${weeks} weeks`}
        describe={`Workouts per week for ${weeks} weeks. ${data.workouts.length} in total${goal ? `, goal of ${goal} met in ${hit} weeks` : ''}.`} /></Card>
      {data.muscles.length ? <Section title="Sets per muscle, last 7 days"><RankedBars data={data.muscles.map((m) => ({ name: m.muscle, value: m.sets }))} /></Section> : null}
      <Section title="Exercises">
        {data.rows.map(({ e, now, change }) => (
          <Row key={e.id} title={e.name} onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: e.id } })}
            detail={now ? `${describeBest([now], 'weight', unit)}${change ? `, ${change}` : ''}` : plural(e.sessions, 'session')} />
        ))}
      </Section>
    </>
  );
}

function Nutrition({ weeks }: { weeks: number }) {
  const router = useRouter();
  const today = useToday();
  const { db, settings: { targets } } = useData();
  const from = weeks === 4 ? addDays(today, -27) : addDays(weekStart(today), -7 * (weeks - 1));
  const entries = useLive(() => entriesBetween(db, from, today), [db, from, today]);
  const [limit, setLimit] = useState(14);
  if (!entries) return <Loading />;
  if (!entries.length) return <Empty title="No food logged in this period" text="Log a few days to see your calories and macros over time." action="Go to Food" onPress={() => router.navigate('/food')} />;

  const byDay = new Map<string, typeof entries>();
  for (const e of entries) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);
  const days = [...byDay].map(([day, list]) => ({ day, n: sumNutrients(list.map((e) => e.nutrients)).totals }));
  // Today is still being eaten, so it would drag every average down.
  const full = days.filter((d) => d.day !== today);
  const mean = (list: typeof days, k: 'kcal' | 'protein' | 'carbs' | 'fat') => (list.length ? list.reduce((s, d) => s + (d.n[k] ?? 0), 0) / list.length : null);
  const goal = targets.kcal;
  const data = weeks === 4
    ? dayRange(from, today).map((d) => { const x = days.find((y) => y.day === d); return { label: shortDate(d), value: x ? Math.round(x.n.kcal ?? 0) : null, detail: longDate(d) }; })
    : Array.from({ length: weeks }, (_, i) => {
      const a = addDays(from, 7 * i), b = addDays(a, 6);
      const list = full.filter((d) => d.day >= a && d.day <= b);
      const m = mean(list, 'kcal');
      return { label: shortDate(a), value: m == null ? null : Math.round(m), detail: `Daily average, week of ${shortDate(a)}, ${plural(list.length, 'day')} logged` };
    });
  const avg = mean(full, 'kcal');
  const near = goal ? full.filter((d) => Math.abs((d.n.kcal ?? 0) - goal) <= goal * 0.1).length : null;
  return (
    <>
      <Card><BarChart data={data} unit="cal" goal={goal ? { value: goal, name: 'your goal' } : undefined} headline={avg == null ? 'First day in progress' : `${formatCount(avg)} cal a day on average`}
        sub={!full.length ? 'Averages start tomorrow' : near == null ? `Over ${plural(full.length, 'logged day')}` : `Within 10% of goal on ${near} of ${plural(full.length, 'logged day')}`}
        describe={`Calories ${weeks === 4 ? 'per day' : 'per day, averaged by week'}. Average ${Math.round(avg ?? 0)}${goal ? `, goal ${goal}` : ''}.`} /></Card>
      {full.length ? (
        <Section title="Daily averages" action={<TextButton label="All nutrients" onPress={() => router.push({ pathname: '/nutrients', params: { day: today, span: 'week' } })} />}>
          {(['protein', 'carbs', 'fat'] as const).map((k) => {
            const m = mean(full, k)!, g = targets[k];
            return <Row key={k} title={k === 'carbs' ? 'Carbs' : k === 'fat' ? 'Fat' : 'Protein'} detail={g ? `${Math.round((m / g) * 100)}% of your ${Math.round(g)} g goal` : undefined} value={`${Math.round(m)} g`} />;
          })}
        </Section>
      ) : null}
      <Section title="Days">
        {[...days].reverse().slice(0, limit).map((d) => (
          <Row key={d.day} title={`${formatCount(d.n.kcal ?? 0)} cal`} detail={`${relativeDay(d.day, today)}: ${Math.round(d.n.protein ?? 0)} g protein, ${Math.round(d.n.carbs ?? 0)} g carbs, ${Math.round(d.n.fat ?? 0)} g fat`} onPress={() => router.navigate({ pathname: '/food', params: { day: d.day, at: Date.now() } })} />
        ))}
        {days.length > limit ? <TextButton label="Show more" onPress={() => setLimit(limit + 30)} /> : null}
      </Section>
    </>
  );
}

function Body({ weeks }: { weeks: number }) {
  const today = useToday();
  const { db, settings: { unit, goalWeightKg } } = useData();
  const { toast } = useOverlays();
  const [open, setOpen] = useState(false);
  const from = addDays(today, -7 * weeks);
  const list = useLive(() => bodyWeights(db, from), [db, from]);
  if (!list) return <Loading />;
  const points = list.map((w) => ({ x: daysBetween(from, w.day), value: +fromKg(w.kg, unit).toFixed(1), label: shortDate(w.day), detail: longDate(w.day) }));
  const now = points[points.length - 1];
  const change = points.length > 1 ? now!.value - points[0]!.value : 0;
  const goal = goalWeightKg ? +fromKg(goalWeightKg, unit).toFixed(1) : null;
  return (
    <>
      {now ? (
        <Card><LineChart points={points} unit={unit} goal={goal ? { value: goal, name: 'your goal' } : undefined} headline={`${now.value} ${unit}`}
          sub={points.length > 1 ? `${change === 0 ? 'No change' : `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change).toFixed(1)} ${unit}`} since ${points[0]!.label}${goal ? `, ${Math.abs(now.value - goal).toFixed(1)} ${unit} from goal` : ''}` : `Weighed ${relativeDayInline(list[0]!.day, today)}`}
          describe={`Body weight: from ${points[0]!.value} to ${now.value} ${unit}.`} /></Card>
      ) : <T tone="soft" style={{ paddingVertical: 16 }}>No weigh-ins in this period.</T>}
      <Button label="Weigh in" onPress={() => setOpen(true)} style={{ marginTop: 12 }} />
      {list.length ? (
        <Section title="Weigh-ins">
          {[...list].reverse().slice(0, 30).map((w) => (
            <Row key={w.day} title={`${formatWeight(w.kg, unit, 1)} ${unit}`} detail={longDate(w.day)}
              right={<IconButton icon="close" size={20} label={`Delete weigh-in from ${shortDate(w.day)}`} style={{ marginRight: -12 }} onPress={() => {
                void deleteBodyWeight(db, w.day).then(dataChanged);
                toast('Weigh-in deleted', () => { void setBodyWeight(db, w.day, w.kg).then(dataChanged); });
              }} />} />
          ))}
        </Section>
      ) : null}
      <WeighIn open={open} onClose={() => setOpen(false)} day={today} current={list[list.length - 1]?.kg ?? null} />
    </>
  );
}

function Empty({ title, text, action, onPress }: { title: string; text: string; action: string; onPress: () => void }) {
  return (
    <View style={{ paddingTop: 28, paddingHorizontal: 6, gap: 10 }}>
      <T v="heading">{title}</T>
      <T tone="soft">{text}</T>
      <Button kind="secondary" label={action} onPress={onPress} style={{ marginTop: 6 }} />
    </View>
  );
}
