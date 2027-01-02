import { isRunningInExpoGo } from 'expo';
import { Linking, Platform } from 'react-native';
import { addDays, fromDay, type Day } from '../domain/dates';
import type { HealthKind, Reading, Sleep, WatchWorkout } from '../domain/health';

const supported = Platform.OS === 'android' && !isRunningInExpoGo();
const PROVIDER = 'com.google.android.apps.healthdata';
// Loaded on demand: Expo Go does not have it, and nobody who leaves this off needs it.
const load = () => import('react-native-health-connect');

const RECORD = { steps: 'Steps', weight: 'Weight', workouts: 'ExerciseSession', heart: 'HeartRate', sleep: 'SleepSession' } as const satisfies Record<HealthKind, string>;
const AWAKE = [1, 3, 7];

const startOf = (day: Day) => { const d = fromDay(day); d.setHours(0, 0, 0, 0); return d; };
/** From the start of one day to the end of another. */
const between = (from: Day, to: Day) => ({ operator: 'between' as const, startTime: startOf(from).toISOString(), endTime: startOf(addDays(to, 1)).toISOString() });

let ready: Promise<unknown> | null = null;
async function client() {
  const H = await load();
  ready ??= H.initialize().catch((e: unknown) => { ready = null; throw e; });
  await ready;
  return H;
}

async function readAll<T extends 'Weight' | 'ExerciseSession' | 'SleepSession'>(type: T, from: Day, to: Day) {
  const H = await client();
  const first = await H.readRecords(type, { timeRangeFilter: between(from, to) });
  const all = [...first.records];
  for (let next = first.pageToken; next;) {
    const more = await H.readRecords(type, { timeRangeFilter: between(from, to), pageToken: next });
    all.push(...more.records);
    next = more.pageToken;
  }
  return all;
}

/** Reads Health Connect, Android's store that phones, watches and scales share. Never writes to it. */
export const health = {
  /** `install`: the phone could have it but the app is missing or too old, which only happens before Android 14. */
  async status(): Promise<'ready' | 'install' | 'none'> {
    if (!supported) return 'none';
    const H = await load();
    const s = await H.getSdkStatus();
    if (s === H.SdkAvailabilityStatus.SDK_AVAILABLE) return 'ready';
    return s === H.SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED ? 'install' : 'none';
  },
  async granted(): Promise<HealthKind[]> {
    const all = await (await client()).getGrantedPermissions();
    return (Object.keys(RECORD) as HealthKind[]).filter((k) => all.some((p) => p.accessType === 'read' && p.recordType === RECORD[k]));
  },
  /** Shows Android's own prompt for this one kind. Android stops showing it after two refusals. */
  async ask(kind: HealthKind): Promise<boolean> {
    await (await client()).requestPermission([{ accessType: 'read', recordType: RECORD[kind] }]);
    return (await this.granted()).includes(kind);
  },
  async openSettings() { (await client()).openHealthConnectSettings(); },
  install: () => Linking.openURL(`market://details?id=${PROVIDER}&url=healthconnect%3A%2F%2Fonboarding`),

  /** Steps per day. Health Connect merges phone and watch itself, so nothing counts twice. */
  async steps(from: Day, to: Day): Promise<Map<Day, number>> {
    const groups = await (await client()).aggregateGroupByPeriod({ recordType: 'Steps', timeRangeFilter: between(from, to), timeRangeSlicer: { period: 'DAYS', length: 1 } });
    return new Map(groups.filter((g) => g.result.COUNT_TOTAL > 0).map((g) => [g.startTime.slice(0, 10), Math.round(g.result.COUNT_TOTAL)]));
  },
  async weights(from: Day, to: Day): Promise<Reading[]> {
    return (await readAll('Weight', from, to)).map((r) => ({ at: Date.parse(r.time), kg: r.weight.inKilograms }));
  },
  async workouts(from: Day, to: Day): Promise<WatchWorkout[]> {
    return (await readAll('ExerciseSession', from, to)).map((r) => ({ start: Date.parse(r.startTime), end: Date.parse(r.endTime), type: r.exerciseType, title: r.title ?? null, app: r.metadata?.dataOrigin ?? '' }));
  },
  /** The lowest and highest measured that day. */
  async heart(day: Day): Promise<{ min: number; max: number } | null> {
    const r = await (await client()).aggregateRecord({ recordType: 'HeartRate', timeRangeFilter: between(day, day) });
    return r.BPM_MAX > 0 ? { min: Math.round(r.BPM_MIN), max: Math.round(r.BPM_MAX) } : null;
  },
  async sleep(from: Day, to: Day): Promise<Sleep[]> {
    // A night that ends on the first day began the day before.
    return (await readAll('SleepSession', addDays(from, -1), to)).map((r) => {
      const stages = r.stages ?? [];
      const awake = stages.filter((s) => AWAKE.includes(s.stage)).reduce((ms, s) => ms + Date.parse(s.endTime) - Date.parse(s.startTime), 0);
      return { start: Date.parse(r.startTime), end: Date.parse(r.endTime), awakeMs: stages.length ? awake : null };
    });
  },
};
