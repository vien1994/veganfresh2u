import { scaleNutrients, type Nutrients } from './nutrients';

export type FoodSource = 'usda' | 'off' | 'fdc' | 'custom';
export type BasisUnit = 'g' | 'ml' | 'serving';

/** `amount` is in the food's basis unit: grams, millilitres, or label servings. */
export type Portion = { label: string; amount: number };

export type Food = {
  id: number | null;
  source: FoodSource;
  sourceId: string | null;
  barcode: string | null;
  name: string;
  detail: string | null;
  brand: string | null;
  /** `nutrients` describe this much of the food, e.g. 100 g or 1 serving. */
  basisAmount: number;
  basisUnit: BasisUnit;
  nutrients: Nutrients;
  portions: Portion[];
  /** What was logged last time, offered again as the default. */
  last: { portion: string; quantity: number } | null;
};

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snacks'] as const;
export type Meal = (typeof MEALS)[number];
export const MEAL_LABEL: Record<Meal, string> = {
  breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snacks: 'Snacks',
};

export function mealForHour(hour: number): Meal {
  if (hour >= 4 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 15) return 'lunch';
  if (hour >= 17 && hour < 22) return 'dinner';
  return 'snacks';
}

const GRAMS_PER_OZ = 28.349523125;
const ML_PER_FL_OZ = 29.5735295625;

/** Every way this food can be measured, household portions first. */
export function portionsFor(food: Pick<Food, 'basisUnit' | 'portions'>): Portion[] {
  const units: Portion[] =
    food.basisUnit === 'g' ? [{ label: 'g', amount: 1 }, { label: 'oz', amount: GRAMS_PER_OZ }]
    : food.basisUnit === 'ml' ? [{ label: 'ml', amount: 1 }, { label: 'fl oz', amount: ML_PER_FL_OZ }]
    : [{ label: 'serving', amount: 1 }];
  const seen = new Set(units.map((u) => u.label));
  return [...food.portions.filter((p) => p.amount > 0 && !seen.has(p.label)), ...units];
}

export function defaultChoice(food: Food): { portion: Portion; quantity: number } {
  const all = portionsFor(food);
  const last = food.last && all.find((p) => p.label === food.last!.portion);
  if (last) return { portion: last, quantity: food.last!.quantity };
  const first = all[0]!;
  return { portion: first, quantity: first.label === 'g' || first.label === 'ml' ? 100 : 1 };
}

export function nutrientsFor(food: Pick<Food, 'nutrients' | 'basisAmount'>, amount: number): Nutrients {
  return scaleNutrients(food.nutrients, amount / food.basisAmount);
}

export function describeAmount(quantity: number, portion: string): string {
  const q = String(+quantity.toFixed(2));
  if (/^(g|ml|oz|fl oz)$/.test(portion)) return `${q} ${portion}`;
  const one = portion.match(/^1 (.+)$/);
  if (one) return `${q} ${one[1]}`;
  return quantity === 1 ? portion : `${q} × ${portion}`;
}
