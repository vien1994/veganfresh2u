export const NUTRIENT_KEYS = [
  'kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar',
  'satFat', 'monoFat', 'polyFat', 'transFat', 'cholesterol',
  'sodium', 'potassium', 'calcium', 'iron', 'magnesium',
  'phosphorus', 'zinc', 'copper', 'manganese', 'selenium',
  'vitA', 'vitC', 'vitD', 'vitE', 'vitK',
  'b1', 'b2', 'b3', 'b5', 'b6', 'folate', 'b12',
  'choline',
] as const;

export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

/** A missing key means the source did not report it. It is never treated as zero. */
export type Nutrients = Partial<Record<NutrientKey, number>>;

export type NutrientMeta = {
  label: string;
  unit: 'kcal' | 'g' | 'mg' | 'mcg';
  /** FDA Daily Value (2,000 kcal diet). Null where the FDA sets none. */
  dv: number | null;
  /** `reach`: get at least this much. `limit`: stay under it. */
  kind: 'reach' | 'limit' | 'info';
  group: 'energy' | 'macro' | 'mineral' | 'vitamin';
  /** Shown indented under this nutrient, as on a Nutrition Facts label. */
  parent?: NutrientKey;
};

// Daily Values: fda.gov/food/nutrition-facts-label/daily-value-nutrition-and-supplement-facts-labels
export const NUTRIENTS: Record<NutrientKey, NutrientMeta> = {
  kcal: { label: 'Calories', unit: 'kcal', dv: 2000, kind: 'info', group: 'energy' },
  fat: { label: 'Total fat', unit: 'g', dv: 78, kind: 'reach', group: 'macro' },
  satFat: { label: 'Saturated fat', unit: 'g', dv: 20, kind: 'limit', group: 'macro', parent: 'fat' },
  transFat: { label: 'Trans fat', unit: 'g', dv: null, kind: 'info', group: 'macro', parent: 'fat' },
  monoFat: { label: 'Monounsaturated fat', unit: 'g', dv: null, kind: 'info', group: 'macro', parent: 'fat' },
  polyFat: { label: 'Polyunsaturated fat', unit: 'g', dv: null, kind: 'info', group: 'macro', parent: 'fat' },
  cholesterol: { label: 'Cholesterol', unit: 'mg', dv: 300, kind: 'limit', group: 'macro' },
  sodium: { label: 'Sodium', unit: 'mg', dv: 2300, kind: 'limit', group: 'macro' },
  carbs: { label: 'Total carbohydrate', unit: 'g', dv: 275, kind: 'reach', group: 'macro' },
  fiber: { label: 'Dietary fiber', unit: 'g', dv: 28, kind: 'reach', group: 'macro', parent: 'carbs' },
  sugar: { label: 'Total sugars', unit: 'g', dv: null, kind: 'info', group: 'macro', parent: 'carbs' },
  protein: { label: 'Protein', unit: 'g', dv: 50, kind: 'reach', group: 'macro' },
  potassium: { label: 'Potassium', unit: 'mg', dv: 4700, kind: 'reach', group: 'mineral' },
  calcium: { label: 'Calcium', unit: 'mg', dv: 1300, kind: 'reach', group: 'mineral' },
  iron: { label: 'Iron', unit: 'mg', dv: 18, kind: 'reach', group: 'mineral' },
  magnesium: { label: 'Magnesium', unit: 'mg', dv: 420, kind: 'reach', group: 'mineral' },
  phosphorus: { label: 'Phosphorus', unit: 'mg', dv: 1250, kind: 'reach', group: 'mineral' },
  zinc: { label: 'Zinc', unit: 'mg', dv: 11, kind: 'reach', group: 'mineral' },
  copper: { label: 'Copper', unit: 'mg', dv: 0.9, kind: 'reach', group: 'mineral' },
  manganese: { label: 'Manganese', unit: 'mg', dv: 2.3, kind: 'reach', group: 'mineral' },
  selenium: { label: 'Selenium', unit: 'mcg', dv: 55, kind: 'reach', group: 'mineral' },
  vitA: { label: 'Vitamin A', unit: 'mcg', dv: 900, kind: 'reach', group: 'vitamin' },
  vitC: { label: 'Vitamin C', unit: 'mg', dv: 90, kind: 'reach', group: 'vitamin' },
  vitD: { label: 'Vitamin D', unit: 'mcg', dv: 20, kind: 'reach', group: 'vitamin' },
  vitE: { label: 'Vitamin E', unit: 'mg', dv: 15, kind: 'reach', group: 'vitamin' },
  vitK: { label: 'Vitamin K', unit: 'mcg', dv: 120, kind: 'reach', group: 'vitamin' },
  b1: { label: 'Thiamin (B1)', unit: 'mg', dv: 1.2, kind: 'reach', group: 'vitamin' },
  b2: { label: 'Riboflavin (B2)', unit: 'mg', dv: 1.3, kind: 'reach', group: 'vitamin' },
  b3: { label: 'Niacin (B3)', unit: 'mg', dv: 16, kind: 'reach', group: 'vitamin' },
  b5: { label: 'Pantothenic acid (B5)', unit: 'mg', dv: 5, kind: 'reach', group: 'vitamin' },
  b6: { label: 'Vitamin B6', unit: 'mg', dv: 1.7, kind: 'reach', group: 'vitamin' },
  folate: { label: 'Folate (B9)', unit: 'mcg', dv: 400, kind: 'reach', group: 'vitamin' },
  b12: { label: 'Vitamin B12', unit: 'mcg', dv: 2.4, kind: 'reach', group: 'vitamin' },
  choline: { label: 'Choline', unit: 'mg', dv: 550, kind: 'reach', group: 'vitamin' },
};

/** Row order of a US Nutrition Facts label. */
export const LABEL_ORDER = Object.keys(NUTRIENTS) as NutrientKey[];

export function scaleNutrients(n: Nutrients, factor: number): Nutrients {
  const out: Nutrients = {};
  for (const k of NUTRIENT_KEYS) {
    const v = n[k];
    if (v != null) out[k] = v * factor;
  }
  return out;
}

export type NutrientTotals = {
  totals: Nutrients;
  /** How many of the summed foods reported each nutrient. */
  reported: Partial<Record<NutrientKey, number>>;
  count: number;
};

export function sumNutrients(list: Nutrients[]): NutrientTotals {
  const totals: Nutrients = {};
  const reported: Partial<Record<NutrientKey, number>> = {};
  for (const n of list) {
    for (const k of NUTRIENT_KEYS) {
      const v = n[k];
      if (v == null) continue;
      totals[k] = (totals[k] ?? 0) + v;
      reported[k] = (reported[k] ?? 0) + 1;
    }
  }
  return { totals, reported, count: list.length };
}

export const kcalFromMacros = (n: Nutrients) => 4 * (n.protein ?? 0) + 4 * (n.carbs ?? 0) + 9 * (n.fat ?? 0);

/**
 * True when listed calories disagree with the macros by more than 30%, a common sign of a typo in
 * crowd-sourced data. Low-calorie foods are skipped because rounding dominates there.
 */
export function caloriesLookWrong(n: Nutrients): boolean {
  if (n.kcal == null || n.protein == null || n.carbs == null || n.fat == null) return false;
  const fromMacros = kcalFromMacros(n);
  const gap = Math.abs(n.kcal - fromMacros);
  return gap > 30 && gap > 0.3 * Math.max(n.kcal, fromMacros);
}

export function formatAmount(value: number, unit: NutrientMeta['unit']): string {
  const digits = value >= 100 || unit === 'kcal' ? 0 : value >= 10 ? (unit === 'g' ? 0 : 1) : value >= 1 ? 1 : 2;
  const text = String(+value.toFixed(digits));
  return unit === 'kcal' ? text : `${text} ${unit}`;
}
