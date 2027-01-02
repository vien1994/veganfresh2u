import { daysBetween, type Day } from './dates';
import { toKg, type WeightUnit } from './units';
import { NUTRIENT_KEYS, NUTRIENTS, type NutrientKey } from './nutrients';

export type NutritionTargets = Partial<Record<NutrientKey, number>>;

export type Sex = 'male' | 'female';
export type Activity = 'inactive' | 'low' | 'active' | 'very';
export type Aim = 'lose' | 'maintain' | 'gain';
export type BodyInputs = {
  sex: Sex; age: number; heightCm: number; weightKg: number; activity: Activity;
  /** Negative to lose, positive to gain. */
  kgPerWeek: number;
};

/** The energy equations and the vitamin tables below both start here. */
export const MIN_AGE = 19;

/**
 * Calories that keep a weight steady, fitted by the National Academies to energy use measured with doubly labeled water.
 * Dietary Reference Intakes for Energy (2023), table S-1: nationalacademies.org/read/26818/chapter/2
 * Each line is a constant, then what every cm and kg adds. Not for pregnancy or breastfeeding, which have their own.
 */
const ENERGY: Record<Sex, { perYear: number } & Record<Activity, [base: number, perCm: number, perKg: number]>> = {
  male: { perYear: 10.83, inactive: [753.07, 6.5, 14.1], low: [581.47, 8.3, 14.94], active: [1004.82, 6.52, 15.91], very: [-517.88, 15.61, 19.11] },
  female: { perYear: 7.01, inactive: [584.9, 5.72, 11.71], low: [575.77, 6.6, 12.14], active: [710.25, 6.54, 12.34], very: [511.83, 9.07, 12.56] },
};
export function energyNeed(b: Omit<BodyInputs, 'kgPerWeek'>): number {
  const [base, perCm, perKg] = ENERGY[b.sex][b.activity];
  return base - ENERGY[b.sex].perYear * b.age + perCm * b.heightCm + perKg * b.weightKg;
}

/** 3,500 per pound. */
const KCAL_PER_KG = 7700;
/** Below these, general guidance is to diet only with a clinician. */
export const MIN_KCAL: Record<Sex, number> = { female: 1200, male: 1500 };
/**
 * Grams per kg of body weight. 1.6 is where more stops adding muscle on average (Morton 2018), and 1.4 to 2.0 is the range the
 * International Society of Sports Nutrition gives for training (2017). Highest while losing, when muscle is easiest to lose.
 */
export const PROTEIN_PER_KG: Record<Aim, number> = { lose: 2, maintain: 1.6, gain: 1.8 };

export const aimOf = (kgPerWeek: number): Aim => (kgPerWeek < 0 ? 'lose' : kgPerWeek > 0 ? 'gain' : 'maintain');

export type Suggestion = {
  maintenance: number;
  targets: { kcal: number; protein: number; carbs: number; fat: number };
  /** Losing this fast would need less than MIN_KCAL. Never save these targets. */
  tooLow: boolean;
};

const round = (n: number, step: number) => Math.round(n / step) * step;

/** Protein by weight but at most 35% of calories, fat 30%, carbs the rest. All inside the ranges for healthy adults. */
export function suggestTargets(b: BodyInputs): Suggestion {
  const maintenance = energyNeed(b);
  const kcal = round(maintenance + (b.kgPerWeek * KCAL_PER_KG) / 7, 10);
  const protein = round(Math.min(PROTEIN_PER_KG[aimOf(b.kgPerWeek)] * b.weightKg, (0.35 * kcal) / 4), 5);
  const fat = round((0.3 * kcal) / 9, 1);
  const carbs = Math.round((kcal - protein * 4 - fat * 9) / 4);
  return { maintenance: round(maintenance, 10), targets: { kcal, protein, carbs, fat }, tooLow: b.kgPerWeek < 0 && kcal < MIN_KCAL[b.sex] };
}

/** Under the healthy range for the height (BMI 18.5), where the app does not help anyone lose more. */
export const underweight = (heightCm: number, weightKg: number) => weightKg / (heightCm / 100) ** 2 < 18.5;

/** Shares of body weight a week. Losing faster costs more muscle (Helms 2014); gaining faster adds mostly fat (Helms 2023). */
const QUICK = { lose: 0.01, gain: 0.005 };
const PACES: Record<WeightUnit, Record<'lose' | 'gain', [amount: number, label: string][]>> = {
  lb: { lose: [[0.5, '½ lb'], [1, '1 lb'], [1.5, '1½ lb'], [2, '2 lb']], gain: [[0.25, '¼ lb'], [0.5, '½ lb'], [0.75, '¾ lb']] },
  kg: { lose: [[0.25, '0.25 kg'], [0.5, '0.5 kg'], [0.75, '0.75 kg'], [1, '1 kg']], gain: [[0.1, '0.1 kg'], [0.2, '0.2 kg'], [0.35, '0.35 kg']] },
};
export type Pace = { kgPerWeek: number; label: string; kcal: number; /** Too few calories to offer. */ tooLow: boolean; quick: boolean };

/** How fast someone could go, with what each speed means in calories. */
export function paces(b: Omit<BodyInputs, 'kgPerWeek'>, aim: 'lose' | 'gain', unit: WeightUnit): Pace[] {
  return PACES[unit][aim].map(([amount, label]) => {
    const kg = toKg(amount, unit), kgPerWeek = aim === 'lose' ? -kg : kg;
    const { targets, tooLow } = suggestTargets({ ...b, kgPerWeek });
    return { kgPerWeek, label, kcal: targets.kcal, tooLow, quick: kg > QUICK[aim] * b.weightKg };
  });
}

/** The listed speed a saved one stands for, whatever unit it was picked in. */
export function nearestPace(list: Pace[], kgPerWeek: number | null): Pace | undefined {
  if (kgPerWeek == null) return undefined;
  const off = (p: Pace) => Math.abs(p.kgPerWeek - kgPerWeek);
  const near = [...list].sort((a, b) => off(a) - off(b))[0];
  return near && off(near) < 0.06 ? near : undefined;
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
  if (!body || age < MIN_AGE) return dv;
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
