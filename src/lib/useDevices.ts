import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { addDays, today, type Day } from '../domain/dates';
import { sleepByDay, weighInsToAdd, workoutsOnce, type HealthKind, type WatchWorkout } from '../domain/health';
import { bodyWeights, loadImported, saveImported, setBodyWeight } from '../db/settings';
import type { Db } from '../db/types';
import { useData } from './data';
import { health } from './healthSource';
import { dataChanged, useLive } from './live';

/** Goes up each time the app comes back to the front, when a watch or scale may have sent something new. */
export function useReturns(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setN((x) => x + 1); });
    return () => sub.remove();
  }, []);
  return n;
}

/** Permission can be taken away in Android's settings at any time. That means no data, never a broken screen. */
const orNull = <T>(p: Promise<T>): Promise<T | null> => p.catch((e: unknown) => { console.warn('Health Connect', e); return null; });

export type DeviceDay = { steps?: number | null; heart?: { min: number; max: number } | null; sleepMs?: number | null };

/** What the phone and watch measured on a day, for the kinds that are on. A kind that is on without data is null. */
export function useDeviceDay(day: Day): DeviceDay | undefined {
  const { settings: { devices } } = useData();
  const returns = useReturns();
  return useLive(async () => {
    const [steps, heart, sleep] = await Promise.all([
      devices.steps ? orNull(health.steps(day, day)) : undefined, devices.heart ? orNull(health.heart(day)) : undefined, devices.sleep ? orNull(health.sleep(day, day)) : undefined,
    ]);
    return {
      ...(devices.steps ? { steps: steps?.get(day) ?? null } : {}), ...(devices.heart ? { heart: heart ?? null } : {}),
      ...(devices.sleep ? { sleepMs: sleep ? sleepByDay(sleep).get(day) ?? null : null } : {}),
    };
  }, [devices, day, returns]);
}

export function useWatchWorkouts(day: Day): WatchWorkout[] {
  const { settings: { devices } } = useData();
  const returns = useReturns();
  return useLive(async () => (devices.workouts ? workoutsOnce((await orNull(health.workouts(day, day))) ?? []) : []), [devices.workouts, day, returns]) ?? [];
}

/** How many days back a sync looks. Health Connect shares the 30 days before permission, and everything after. */
const LOOK_BACK = 29;
let running: Promise<number> | null = null;

/** Writes new scale readings into the weigh-ins. Returns how many. Only one runs at a time, or two could add the same day. */
export function importWeights(db: Db): Promise<number> {
  running ??= (async () => {
    const to = today(), from = addDays(to, -LOOK_BACK);
    const readings = await health.weights(from, to);
    const logged = new Map((await bodyWeights(db, from)).map((w) => [w.day, w.kg]));
    const { write, seen } = weighInsToAdd(readings, logged, await loadImported(db));
    for (const w of write) await setBodyWeight(db, w.day, w.kg);
    if (write.length) { await saveImported(db, seen, from); dataChanged(); }
    return write.length;
  })().finally(() => { running = null; });
  return running;
}

/** Keeps weigh-ins up to date while the app is open. Renders nothing. */
export function DeviceSync(): null {
  const { db, settings: { devices } } = useData();
  const returns = useReturns();
  useEffect(() => { if (devices.weight) void orNull(importWeights(db)); }, [db, devices.weight, returns]);
  return null;
}

/** The newest thing each connected kind has, to show that it works. Undefined while loading; null when access is off. */
export function useLatest(kind: HealthKind, on: boolean): { allowed: boolean; has: boolean } | undefined {
  const returns = useReturns();
  return useLive(async () => {
    if (!on) return { allowed: false, has: false };
    const allowed = ((await orNull(health.granted())) ?? []).includes(kind);
    if (!allowed) return { allowed, has: false };
    const to = today(), from = addDays(to, -6);
    const has = kind === 'steps' ? !!(await orNull(health.steps(from, to)))?.size : kind === 'weight' ? !!(await orNull(health.weights(addDays(to, -LOOK_BACK), to)))?.length
      : kind === 'workouts' ? !!(await orNull(health.workouts(addDays(to, -LOOK_BACK), to)))?.length : kind === 'heart' ? !!(await orNull(health.heart(to))) : !!(await orNull(health.sleep(from, to)))?.length;
    return { allowed, has };
  }, [kind, on, returns]);
}
