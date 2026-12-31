import type { BasisUnit, Food } from '../domain/food';
import { sameBarcode, usdaBarcodeForms } from '../domain/barcode';
import type { NutrientKey, Nutrients } from '../domain/nutrients';
import { getJson } from './http';

const API = 'https://api.nal.usda.gov/fdc/v1/foods/search';

/** FoodData Central nutrient ids. Search results already use the units in NUTRIENTS. */
const FDC_IDS: Record<number, NutrientKey> = {
  1008: 'kcal', 1003: 'protein', 1005: 'carbs', 1004: 'fat', 1079: 'fiber', 2000: 'sugar',
  1258: 'satFat', 1292: 'monoFat', 1293: 'polyFat', 1257: 'transFat', 1253: 'cholesterol',
  1093: 'sodium', 1092: 'potassium', 1087: 'calcium', 1089: 'iron', 1090: 'magnesium', 1091: 'phosphorus',
  1095: 'zinc', 1098: 'copper', 1101: 'manganese', 1103: 'selenium', 1106: 'vitA', 1162: 'vitC', 1114: 'vitD',
  1109: 'vitE', 1185: 'vitK', 1165: 'b1', 1166: 'b2', 1167: 'b3', 1170: 'b5', 1175: 'b6', 1190: 'folate',
  1178: 'b12', 1180: 'choline',
};
const VITAMIN_D_IU = 1110; // 40 IU = 1 mcg. Many branded labels report only this one.

type FdcFood = {
  fdcId: number; description: string; brandName?: string; brandOwner?: string; gtinUpc?: string;
  servingSize?: number; servingSizeUnit?: string; householdServingFullText?: string;
  foodNutrients?: { nutrientId?: number; value?: number }[];
};

const titleCase = (s: string) =>
  s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()) : s;

export function parseFdcFood(f: FdcFood, barcode: string | null = null): Food | null {
  const nutrients: Nutrients = {};
  let vitaminDIu: number | undefined;
  for (const n of f.foodNutrients ?? []) {
    if (n.nutrientId == null || n.value == null) continue;
    if (n.nutrientId === VITAMIN_D_IU) vitaminDIu = n.value;
    const key = FDC_IDS[n.nutrientId];
    if (key) nutrients[key] = n.value;
  }
  if (nutrients.vitD == null && vitaminDIu != null) nutrients.vitD = vitaminDIu / 40;
  if (nutrients.kcal == null) return null;

  const unit = f.servingSizeUnit?.toLowerCase();
  const basisUnit: BasisUnit = unit === 'ml' || unit === 'mlt' ? 'ml' : 'g';
  const known = unit === 'g' || unit === 'grm' || unit === 'gm' || basisUnit === 'ml';
  const serving = known && f.servingSize ? f.servingSize : null;
  const household = f.householdServingFullText?.trim().toLowerCase();
  const measure = serving ? `${+serving.toFixed(1)} ${basisUnit}` : '';
  return {
    id: null, source: 'fdc', sourceId: String(f.fdcId), barcode, name: titleCase(f.description), detail: null,
    brand: f.brandName || f.brandOwner ? titleCase(f.brandName || f.brandOwner!) : null,
    basisAmount: 100, basisUnit, nutrients,
    portions: serving ? [{ label: `1 serving (${household ? `${household}, ` : ''}${measure})`, amount: serving }] : [],
    last: null,
  };
}

async function search(query: string, apiKey: string, pageSize: number): Promise<FdcFood[]> {
  const params = new URLSearchParams({ api_key: apiKey, query, dataType: 'Branded', pageSize: String(pageSize) });
  const { body } = await getJson(`${API}?${params.toString()}`);
  return (body as { foods?: FdcFood[] } | null)?.foods ?? [];
}

export async function searchBranded(query: string, apiKey: string): Promise<Food[]> {
  // "+" makes a word required; without it any single matching word counts.
  const words = query.toLowerCase().match(/[a-z0-9%']+/g) ?? [];
  if (!words.length) return [];
  const foods = await search(words.map((w) => `+${w}`).join(' '), apiKey, 25);
  return foods.map((f) => parseFdcFood(f)).filter((f): f is Food => f != null);
}

export async function lookupUsdaBarcode(barcode: string, apiKey: string): Promise<Food | null> {
  const foods = await search(usdaBarcodeForms(barcode).join(' OR '), apiKey, 5);
  const hit = foods.find((f) => f.gtinUpc && sameBarcode(f.gtinUpc, barcode));
  return hit ? parseFdcFood(hit, barcode) : null;
}
