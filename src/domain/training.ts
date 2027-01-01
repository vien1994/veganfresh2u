import { fromKg, toKg, type WeightUnit } from './units';

/** What a set records: load and reps, reps with optional added load, a hold, or distance over time. */
export type ExerciseKind = 'weight' | 'bodyweight' | 'time' | 'cardio';
export type Equipment = 'Barbell' | 'Dumbbell' | 'Machine' | 'Cable' | 'Bodyweight' | 'Kettlebell' | 'Cardio';
export type Muscle =
  | 'Chest' | 'Back' | 'Shoulders' | 'Biceps' | 'Triceps' | 'Quads' | 'Hamstrings' | 'Glutes' | 'Calves' | 'Core' | 'Cardio';

/** How people talk about a session: "legs", not "quads, hamstrings and calves". */
export const GROUPS = ['Chest', 'Back', 'Shoulders', 'Legs', 'Arms', 'Core', 'Cardio'] as const;
export type Group = (typeof GROUPS)[number];
const GROUP_OF: Record<Muscle, Group> = {
  Chest: 'Chest', Back: 'Back', Shoulders: 'Shoulders', Core: 'Core', Cardio: 'Cardio',
  Quads: 'Legs', Hamstrings: 'Legs', Glutes: 'Legs', Calves: 'Legs', Biceps: 'Arms', Triceps: 'Arms',
};
export const groupOf = (m: Muscle): Group => GROUP_OF[m];

/** Names a workout by what it trained, e.g. "Chest and back". Takes one muscle per set, so the most-trained come first. */
export function nameForMuscles(perSet: Muscle[]): string {
  const counts = new Map<Group, number>();
  for (const m of perSet) counts.set(GROUP_OF[m], (counts.get(GROUP_OF[m]) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  if (!top.length) return 'Workout';
  if (top.length >= 4) return 'Full body';
  const [first, ...rest] = top;
  const others = rest.map((g) => g.toLowerCase());
  return [first, ...others].join(others.length > 1 ? ', ' : ' and ').replace(/, (\w+)$/, ' and $1');
}

export type SetValues = { weightKg: number | null; reps: number | null; seconds: number | null; meters: number | null };

/** Estimated one-rep max (Epley). Above 12 reps the formula is unreliable, so it returns null. */
export function estimate1Rm(weightKg: number | null, reps: number | null): number | null {
  if (!weightKg || !reps || reps > 12) return null;
  return reps === 1 ? weightKg : weightKg * (1 + reps / 30);
}

export function best1Rm(sets: Pick<SetValues, 'weightKg' | 'reps'>[]): number | null {
  let best: number | null = null;
  for (const s of sets) {
    const e = estimate1Rm(s.weightKg, s.reps);
    if (e != null && (best == null || e > best)) best = e;
  }
  return best;
}

export const volumeKg = (sets: Pick<SetValues, 'weightKg' | 'reps'>[]) =>
  sets.reduce((sum, s) => sum + (s.weightKg ?? 0) * (s.reps ?? 0), 0);

const LOWER: Muscle[] = ['Quads', 'Hamstrings', 'Glutes'];

/** Smallest sensible jump: bigger for lower-body barbell lifts, one pair of small plates elsewhere. */
export function incrementKg(equipment: Equipment, muscle: Muscle, unit: WeightUnit): number {
  const big = equipment === 'Barbell' && LOWER.includes(muscle);
  return unit === 'lb' ? toKg(big ? 10 : 5, 'lb') : big ? 5 : 2.5;
}

export type NextSet = { weightKg: number | null; reps: number };
export type Progression = {
  action: 'start' | 'add-weight' | 'add-reps' | 'reduce';
  sets: NextSet[];
  weightKg: number | null;
};

type Session = Pick<SetValues, 'weightKg' | 'reps'>[];

/**
 * Double progression. Work up to the top of the rep range on every set, then add weight and start
 * again from the bottom. Three sessions in a row at one weight without more total reps means
 * stalled, so drop 10% and rebuild, unless every set is within a rep of the top and about to break through. `sessions` holds working sets only, newest first.
 */
export function planNext(opts: {
  sessions: Session[]; sets: number; repMin: number; repMax: number; stepKg: number; unit: WeightUnit; bodyweight?: boolean; barbell?: boolean;
}): Progression {
  const { sessions, sets, repMin, repMax, stepKg, unit } = opts;
  const fill = (weightKg: number | null, reps: number) => Array.from({ length: sets }, () => ({ weightKg, reps }));
  const last = sessions[0]?.filter((s) => s.reps);
  if (!last?.length) return { action: 'start', sets: fill(null, repMin), weightKg: null };

  const top = Math.max(...last.map((s) => s.weightKg ?? 0));
  const atTop = last.filter((s) => (s.weightKg ?? 0) === top);
  const weight = top > 0 ? top : null;

  if (atTop.length >= sets && atTop.every((s) => s.reps! >= repMax)) {
    // Bodyweight moves without added load keep climbing in reps; the lifter decides when to add load.
    if (opts.bodyweight && weight == null) return { action: 'add-reps', sets: atTop.slice(0, sets).map((s) => ({ weightKg: null, reps: s.reps! + 1 })), weightKg: null };
    const next = snap(top + stepKg, unit, opts.barbell);
    return { action: 'add-weight', sets: fill(next, repMin), weightKg: next };
  }

  const repsAtTop = (session: Session) => {
    const at = session.filter((s) => Math.abs((s.weightKg ?? 0) - top) < 0.01);
    return at.length ? at.reduce((n, s) => n + (s.reps ?? 0), 0) : null;
  };
  if (weight != null && sessions.length >= 3) {
    const [a, b, c] = sessions.slice(0, 3).map(repsAtTop) as [number | null, number | null, number | null];
    const nearTop = atTop.length >= sets && atTop.every((s) => s.reps! >= repMax - 1);
    if (!nearTop && a != null && b != null && c != null && a <= b && b <= c) {
      const next = snap(top * 0.9, unit, opts.barbell);
      return { action: 'reduce', sets: fill(next, repMin), weightKg: next };
    }
  }

  // Same weight: one more rep than last time on each set, held inside the range.
  const plan = Array.from({ length: sets }, (_, i) => {
    const prev = atTop[i]?.reps ?? atTop[atTop.length - 1]!.reps!;
    return { weightKg: weight, reps: Math.min(Math.max(prev + 1, repMin), repMax) };
  });
  return { action: 'add-reps', sets: plan, weightKg: weight };
}

/** Rounds to a load the gym can make. A barbell takes plates in pairs, so its smallest jump is double. */
function snap(kg: number, unit: WeightUnit, barbell = false): number {
  const step = (unit === 'lb' ? 2.5 : 1.25) * (barbell ? 2 : 1);
  return toKg(Math.round(fromKg(kg, unit) / step) * step, unit);
}

export const PLATES: Record<WeightUnit, number[]> = { lb: [45, 35, 25, 10, 5, 2.5], kg: [25, 20, 15, 10, 5, 2.5, 1.25] };
export const BAR: Record<WeightUnit, number> = { lb: 45, kg: 20 };

/** Plates for one side of the bar, heaviest first. `left` is what the plates cannot make up. */
export function platesPerSide(totalKg: number, unit: WeightUnit): { plates: number[]; left: number } {
  let side = (fromKg(totalKg, unit) - BAR[unit]) / 2;
  const plates: number[] = [];
  for (const p of PLATES[unit]) {
    while (side >= p - 0.01) { plates.push(p); side -= p; }
  }
  return { plates, left: side < 0.01 ? 0 : side };
}

/** Trend for noisy daily weigh-ins: mean of the readings in the 7 days ending on each point. */
export function trend(points: { day: number; value: number }[], windowDays = 7): number[] {
  return points.map((p) => {
    const near = points.filter((q) => q.day <= p.day && q.day > p.day - windowDays);
    return near.reduce((s, q) => s + q.value, 0) / near.length;
  });
}
