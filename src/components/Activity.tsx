import { View } from 'react-native';
import { addDays, dayRange, longDate, shortDate, weekStart, type Day } from '../domain/dates';
import { formatHours, sleepByDay } from '../domain/health';
import { formatCount } from '../domain/units';
import { useData } from '../lib/data';
import { health } from '../lib/healthSource';
import { useLive } from '../lib/live';
import { useReturns } from '../lib/useDevices';
import { useToday } from '../lib/useToday';
import { BarChart } from './charts';
import { Card, Loading, T } from './ui';

const HOUR = 3_600_000;
const NOT_READ = 'Could not read this. Check Phone, watch and scale in Settings.';

/** Steps and sleep over time. Read fresh each time, because Health Connect already keeps them. */
export function Activity({ weeks }: { weeks: number }) {
  const { settings: { devices } } = useData();
  const today = useToday();
  const returns = useReturns();
  const from = weeks === 4 ? addDays(today, -27) : addDays(weekStart(today), -7 * (weeks - 1));
  const data = useLive(async () => ({
    steps: devices.steps ? await health.steps(from, today).catch(() => null) : undefined,
    sleep: devices.sleep ? await health.sleep(from, today).then(sleepByDay).catch(() => null) : undefined,
  }), [devices, from, today, returns]);
  if (!data) return <Loading />;
  return (
    <>
      {data.steps !== undefined ? <Bars title="Steps" days={data.steps} from={from} today={today} weeks={weeks} unit="steps" scale={1} show={(n) => `${formatCount(n)} steps`} partial /> : null}
      {data.sleep !== undefined ? <Bars title="Sleep" days={data.sleep} from={from} today={today} weeks={weeks} unit="h" scale={HOUR} show={formatHours} /> : null}
      <T v="small" tone="soft" style={{ marginTop: 12, paddingHorizontal: 6 }}>Starts 30 days before you connected, the most Android shares.</T>
    </>
  );
}

function Bars({ title, days, from, today, weeks, unit, scale, show, partial }: {
  title: string; days: Map<Day, number> | null; from: Day; today: Day; weeks: number; unit: string; /** Divides a value for the axis. */ scale: number; show: (n: number) => string; /** Today is still going, so averages leave it out. */ partial?: boolean;
}) {
  if (!days) return <Card><T v="heading">{title}</T><T tone="soft">{NOT_READ}</T></Card>;
  if (!days.size) return <Card><T v="heading">{title}</T><T tone="soft">Nothing recorded in this period yet.</T></Card>;
  const full = [...days].filter(([d]) => d >= from && !(partial && d === today));
  const mean = (list: [Day, number][]) => (list.length ? list.reduce((s, [, v]) => s + v, 0) / list.length : null);
  const axis = (n: number | null) => (n == null ? null : scale === 1 ? Math.round(n) : +(n / scale).toFixed(1));
  const data = weeks === 4
    ? dayRange(from, today).map((d) => ({ label: shortDate(d), value: axis(days.get(d) ?? null), detail: longDate(d) }))
    : Array.from({ length: weeks }, (_, i) => {
      const a = addDays(from, 7 * i), list = full.filter(([d]) => d >= a && d <= addDays(a, 6));
      return { label: shortDate(a), value: axis(mean(list)), detail: `Daily average, week of ${shortDate(a)}` };
    });
  const avg = mean(full);
  return (
    <Card>
      <View style={{ marginBottom: 6 }}><T v="smallStrong" tone="soft">{title}</T></View>
      <BarChart data={data} unit={unit} headline={avg == null ? 'First day in progress' : `${show(avg)} a ${title === 'Sleep' ? 'night' : 'day'} on average`} sub={avg == null ? 'Averages start tomorrow' : `Over ${full.length} ${full.length === 1 ? 'day' : 'days'}`}
        describe={`${title}${avg == null ? '' : `, ${show(avg)} on average over ${full.length} days`}.`} />
    </Card>
  );
}
