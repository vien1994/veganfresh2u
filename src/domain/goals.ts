import { daysBetween, type Day } from './dates';
import { NUTRIENT_KEYS, NUTRIENTS, type NutrientKey } from './nutrients';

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

/** What the app knows about someone's body. Weight is not here: it comes from the weigh-ins, so it is kept in one place. */
export type Body = Pick<BodyInputs, 'sex' | 'heightCm' | 'activity' | 'kgPerWeek'> & { age: number; /** The day `age` was entered, so it keeps counting. */ ageOn: Day };

export const ageNow = (b: Pick<Body, 'age' | 'ageOn'>, now: Day) => b.age + Math.max(0, Math.floor(daysBetween(b.ageOn, now) / 365.25));

export const suggestFor = (b: Body, weightKg: number, now: Day) => suggestTargets({ ...b, age: ageNow(b, now), weightKg });

/** Ages 19 to 30, 31 to 50, 51 to 70, and over 70. */
type ByAge = number | [number, number, number, number];
/**
 * Recommended intakes (RDA or AI) for adults, where they differ by sex or age, or from the FDA Daily Value.
 * National Academies, Dietary Reference Intakes summary tables, 2019: nationalacademies.org/read/25353/chapter/28
 * Checked against Health Canada's copy of the same tables. Not for pregnancy or breastfeeding, which have their own.
 */
const RECOMMENDED: Partial<Record<NutrientKey, Record<Sex, ByAge>>> = {
  potassium: { male: 3400, female: 2600 },
  calcium: { male: [1000, 1000, 1000, 1200], female: [1000, 1000, 1200, 1200] },
  iron: { male: 8, female: [18, 18, 8, 8] },
  magnesium: { male: [400, 420, 420, 420], female: [310, 320, 320, 320] },
  phosphorus: { male: 700, female: 700 },
  zinc: { male: 11, female: 8 },
  copper: { male: 0.9, female: 0.9 },
  manganese: { male: 2.3, female: 1.8 },
  selenium: { male: 55, female: 55 },
  vitA: { male: 900, female: 700 },
  vitC: { male: 90, female: 75 },
  vitD: { male: [15, 15, 15, 20], female: [15, 15, 15, 20] },
  vitE: { male: 15, female: 15 },
  vitK: { male: 120, female: 90 },
  b1: { male: 1.2, female: 1.1 },
  b2: { male: 1.3, female: 1.1 },
  b3: { male: 16, female: 14 },
  b5: { male: 5, female: 5 },
  b6: { male: [1.3, 1.3, 1.7, 1.7], female: [1.3, 1.3, 1.5, 1.5] },
  folate: { male: 400, female: 400 },
  b12: { male: 2.4, female: 2.4 },
  choline: { male: 550, female: 425 },
};

/** The goal for a nutrient nobody set by hand: fitted to the body if known, else the FDA Daily Value. */
export function defaultTarget(key: NutrientKey, body: Body | null, kcal: number | null, now: Day): number | null {
  const age = body ? ageNow(body, now) : 0;
  const { dv } = NUTRIENTS[key];
  // The adult tables start at 19.
  if (!body || age < 19) return dv;
  // Both come as a share of calories: 14 g of fiber per 1,000, and the FDA's 20 g of saturated fat per 2,000.
  if (key === 'fiber' && kcal) return Math.round((kcal * 14) / 1000);
  if (key === 'satFat' && kcal) return Math.round(kcal / 100);
  const r = RECOMMENDED[key]?.[body.sex];
  return r == null ? dv : typeof r === 'number' ? r : r[age <= 30 ? 0 : age <= 50 ? 1 : age <= 70 ? 2 : 3]!;
}

/** Calories and macros have no default: until someone sets them, the app shows what was eaten and no goal. */
const ONLY_IF_SET: NutrientKey[] = ['kcal', 'protein', 'carbs', 'fat'];

/** Every goal in force: what the user set, and recommended amounts for vitamins, minerals, fiber and limits. */
export function resolveGoals(own: NutritionTargets, body: Body | null, now: Day): NutritionTargets {
  const goals: NutritionTargets = {};
  for (const k of NUTRIENT_KEYS) {
    const v = own[k] ?? (ONLY_IF_SET.includes(k) ? null : defaultTarget(k, body, own.kcal ?? null, now));
    if (v != null) goals[k] = v;
  }
  return goals;
}
