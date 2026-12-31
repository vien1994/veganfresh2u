import { NUTRIENTS, type NutrientKey } from './nutrients';

export type NutritionTargets = Partial<Record<NutrientKey, number>>;

export type Sex = 'male' | 'female';
export type Activity = 'sedentary' | 'light' | 'moderate' | 'high';
export type BodyInputs = {
  sex: Sex; age: number; heightCm: number; weightKg: number; activity: Activity;
  /** Negative to lose, positive to gain. */
  kgPerWeek: number;
};

const ACTIVITY_FACTOR: Record<Activity, number> = { sedentary: 1.2, light: 1.375, moderate: 1.55, high: 1.725 };
const KCAL_PER_KG = 7700;
/** Below these, general guidance is to diet only with a clinician. */
export const MIN_KCAL: Record<Sex, number> = { female: 1200, male: 1500 };

/** Resting energy, Mifflin-St Jeor (1990). */
export const restingKcal = (b: Pick<BodyInputs, 'sex' | 'age' | 'heightCm' | 'weightKg'>) =>
  10 * b.weightKg + 6.25 * b.heightCm - 5 * b.age + (b.sex === 'male' ? 5 : -161);

export type Suggestion = {
  maintenance: number;
  targets: { kcal: number; protein: number; carbs: number; fat: number };
  /** The requested rate would have gone below MIN_KCAL. */
  raisedToMinimum: boolean;
};

const round = (n: number, step: number) => Math.round(n / step) * step;

/** Protein 1.8 g/kg capped at 35% of calories, fat 30%, carbs the rest. */
export function suggestTargets(b: BodyInputs): Suggestion {
  const maintenance = restingKcal(b) * ACTIVITY_FACTOR[b.activity];
  const wanted = maintenance + (b.kgPerWeek * KCAL_PER_KG) / 7;
  const kcal = round(Math.max(wanted, MIN_KCAL[b.sex]), 10);
  const protein = round(Math.min(1.8 * b.weightKg, (0.35 * kcal) / 4), 5);
  const fat = round((0.3 * kcal) / 9, 1);
  const carbs = Math.round((kcal - protein * 4 - fat * 9) / 4);
  return { maintenance: round(maintenance, 10), targets: { kcal, protein, carbs, fat }, raisedToMinimum: wanted < MIN_KCAL[b.sex] };
}

/** The user's own target where set, else the FDA Daily Value. */
export function targetFor(key: NutrientKey, targets: NutritionTargets): number | null {
  return targets[key] ?? NUTRIENTS[key].dv;
}
