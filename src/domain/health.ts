import { toDay, type Day } from './dates';

/** What can be read from a phone, watch or scale. Each is its own choice. */
export const HEALTH_KINDS = ['steps', 'weight', 'workouts', 'heart', 'sleep'] as const;
export type HealthKind = (typeof HEALTH_KINDS)[number];
export const HEALTH_NAMES: Record<HealthKind, string> = { steps: 'Steps', weight: 'Body weight', workouts: 'Watch workouts', heart: 'Heart rate', sleep: 'Sleep' };

type Span = { start: number; end: number };
export type Sleep = Span & { /** Time lying awake, where the watch knows. Null when it only gave a start and an end. */ awakeMs: number | null };
export type WatchWorkout = Span & { type: number; title: string | null; app: string };
export type Reading = { at: number; kg: number };

/** One of each group that overlaps in time: a watch and a phone often both report the same night or run. */
export function withoutRepeats<T extends Span>(list: T[], better: (a: T, b: T) => boolean): T[] {
  const out: T[] = [];
  let until = -Infinity;
  for (const s of [...list].sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && s.start < until) { if (better(s, last)) out[out.length - 1] = s; }
    else out.push(s);
    until = Math.max(until, s.end);
  }
  return out;
}

const length = (s: Span) => s.end - s.start;

/** Milliseconds asleep for each day, counted to the day of waking up. Naps add to it. */
export function sleepByDay(list: Sleep[]): Map<Day, number> {
  const nights = withoutRepeats(list, (a, b) => (a.awakeMs != null) !== (b.awakeMs != null) ? a.awakeMs != null : length(a) > length(b));
  const out = new Map<Day, number>();
  for (const s of nights) {
    const day = toDay(new Date(s.end));
    out.set(day, (out.get(day) ?? 0) + Math.max(0, length(s) - (s.awakeMs ?? 0)));
  }
  return out;
}

export const workoutsOnce = (list: WatchWorkout[]) => withoutRepeats(list, (a, b) => length(a) > length(b));

/** Names for Health Connect's exercise types. The rest say "Workout". */
const WORKOUTS: Record<number, string> = {
  2: 'Badminton', 4: 'Baseball', 5: 'Basketball', 8: 'Bike ride', 9: 'Stationary bike', 10: 'Boot camp', 11: 'Boxing', 13: 'Calisthenics', 16: 'Dancing', 25: 'Elliptical', 26: 'Exercise class',
  32: 'Golf', 34: 'Gymnastics', 36: 'Interval training', 37: 'Hike', 41: 'Jump rope', 44: 'Martial arts', 46: 'Paddling', 48: 'Pilates', 51: 'Rock climbing', 53: 'Rowing', 54: 'Rowing machine',
  56: 'Run', 57: 'Treadmill run', 60: 'Skating', 61: 'Skiing', 62: 'Snowboarding', 64: 'Soccer', 65: 'Softball', 66: 'Squash', 68: 'Stair climbing', 69: 'Stair climber', 70: 'Strength training',
  71: 'Stretching', 73: 'Open water swim', 74: 'Pool swim', 75: 'Table tennis', 76: 'Tennis', 78: 'Volleyball', 79: 'Walk', 81: 'Weightlifting', 82: 'Wheelchair', 83: 'Yoga',
};
export const workoutName = (w: Pick<WatchWorkout, 'type' | 'title'>) => w.title?.trim() || WORKOUTS[w.type] || 'Workout';

const APPS: Record<string, string> = {
  'com.sec.android.app.shealth': 'Samsung Health', 'com.garmin.android.apps.connectmobile': 'Garmin Connect', 'com.fitbit.FitbitMobile': 'Google Health', 'com.google.android.apps.fitness': 'Google Fit',
  'com.withings.wiscale2': 'Withings', 'com.strava': 'Strava', 'com.ouraring.oura': 'Oura',
};
export const appName = (id: string): string | null => APPS[id] ?? null;

/** "7 h 12 min" */
export function formatHours(ms: number): string {
  const minutes = Math.round(ms / 60_000), h = Math.floor(minutes / 60), m = minutes % 60;
  return [h ? `${h} h` : '', m || !h ? `${m} min` : ''].filter(Boolean).join(' ');
}

const same = (a: number | undefined, b: number | undefined) => a != null && b != null && Math.abs(a - b) < 0.005;

/**
 * Which scale readings to write as weigh-ins: the last one of each day. `before` is what earlier syncs wrote, so a weight somebody
 * typed is never replaced, one they deleted does not come back, and a second weighing that day still updates the first.
 */
export function weighInsToAdd(readings: Reading[], logged: Map<Day, number>, before: Record<Day, number>): { write: { day: Day; kg: number }[]; seen: Record<Day, number> } {
  const last = new Map<Day, Reading>();
  for (const r of readings) {
    // Scales also report bags, pets and half steps.
    if (!(r.kg >= 20 && r.kg <= 400)) continue;
    const day = toDay(new Date(r.at)), seen = last.get(day);
    if (!seen || r.at >= seen.at) last.set(day, r);
  }
  const write: { day: Day; kg: number }[] = [];
  const seen = { ...before };
  for (const [day, { kg }] of last) {
    const now = logged.get(day), ours = before[day];
    const typed = now != null && !same(now, ours), deletedByHand = now == null && same(kg, ours);
    if (typed || deletedByHand || same(now, kg)) continue;
    write.push({ day, kg });
    seen[day] = kg;
  }
  return { write, seen };
}
