import { fromKg, type WeightUnit } from './units';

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

/** The heaviest set, and the one with most reps when several share that weight. Null without any reps. */
export function topSet<S extends Pick<SetValues, 'weightKg' | 'reps'>>(sets: S[]): S | null {
  return sets.filter((s) => s.reps).reduce<S | null>((best, s) => {
    const more = best == null ? 1 : (s.weightKg ?? 0) - (best.weightKg ?? 0) || s.reps! - best.reps!;
    return more > 0 ? s : best;
  }, null);
}

const PLATES: Record<WeightUnit, number[]> = { lb: [45, 35, 25, 10, 5, 2.5], kg: [25, 20, 15, 10, 5, 2.5, 1.25] };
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
