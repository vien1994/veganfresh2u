import { USER_AGENT } from '../config';
import type { BasisUnit, Food, Portion } from '../domain/food';
import { NUTRIENTS, type NutrientKey, type Nutrients } from '../domain/nutrients';
import { getJson } from './http';

// Pinned: the server converts products to the schema of the version requested.
// github.com/openfoodfacts/openfoodfacts-server/blob/main/docs/api/ref-api-and-product-schema-change-log.md
const API = 'https://world.openfoodfacts.org/api/v3.6/product/';
const FIELDS = 'code,product_name,brands,serving_size,serving_quantity,serving_quantity_unit,nutrition';

const OFF_IDS: Record<Exclude<NutrientKey, 'kcal'>, string[]> = {
  protein: ['proteins'], fat: ['fat'], carbs: ['carbohydrates-total', 'carbohydrates'], fiber: ['fiber'], sugar: ['sugars'],
  satFat: ['saturated-fat'], monoFat: ['monounsaturated-fat'], polyFat: ['polyunsaturated-fat'], transFat: ['trans-fat'],
  cholesterol: ['cholesterol'], sodium: ['sodium'], potassium: ['potassium'], calcium: ['calcium'], iron: ['iron'],
  magnesium: ['magnesium'], phosphorus: ['phosphorus'], zinc: ['zinc'], copper: ['copper'], manganese: ['manganese'],
  selenium: ['selenium'], vitA: ['vitamin-a'], vitC: ['vitamin-c'], vitD: ['vitamin-d'], vitE: ['vitamin-e'], vitK: ['vitamin-k'],
  b1: ['vitamin-b1'], b2: ['vitamin-b2'], b3: ['vitamin-pp'], b5: ['pantothenic-acid'], b6: ['vitamin-b6'],
  folate: ['folates', 'vitamin-b9'], b12: ['vitamin-b12'], choline: ['choline'],
};

type OffNutrient = { value?: number; value_computed?: number; unit?: string; source?: string };
type OffSet = { nutrients?: Record<string, OffNutrient>; per?: string; per_quantity?: number; per_unit?: string; preparation?: string; source?: string };
type OffProduct = {
  code?: string; product_name?: string; brands?: string; serving_size?: string;
  serving_quantity?: number | string; serving_quantity_unit?: string;
  nutrition?: { aggregated_set?: OffSet; input_sets?: OffSet[] };
};

const IN_GRAMS: Record<string, number> = { g: 1, mg: 1e-3, mcg: 1e-6, 'µg': 1e-6, 'μg': 1e-6 };
const kjToKcal = (kj: number) => kj / 4.184;

function readSet(set: OffSet): Nutrients {
  const raw = set.nutrients ?? {};
  // Values Open Food Facts guessed from ingredients or category are not label data.
  const read = (id: string) => {
    const n = raw[id];
    return n && n.source !== 'estimate' ? n : undefined;
  };
  const valueOf = (n: OffNutrient | undefined) => n?.value ?? n?.value_computed;
  const out: Nutrients = {};

  const kcal = valueOf(read('energy-kcal'));
  const kj = valueOf(read('energy-kj')) ?? valueOf(read('energy'));
  if (kcal != null) out.kcal = kcal;
  else if (kj != null) out.kcal = kjToKcal(kj);

  for (const [key, ids] of Object.entries(OFF_IDS) as [Exclude<NutrientKey, 'kcal'>, string[]][]) {
    for (const id of ids) {
      const n = read(id);
      const v = valueOf(n);
      const toGrams = IN_GRAMS[n?.unit ?? 'g'];
      if (v == null || v < 0 || toGrams == null) continue;
      const unit = NUTRIENTS[key].unit;
      out[key] = (v * toGrams) / (unit === 'g' ? 1 : unit === 'mg' ? 1e-3 : 1e-6);
      break;
    }
  }
  return out;
}

export function parseOffProduct(p: OffProduct, barcode: string): Food | null {
  const name = p.product_name?.trim();
  if (!name) return null;
  const servingQty = Number(p.serving_quantity);
  const hasServing = Number.isFinite(servingQty) && servingQty > 0;
  const servingLabel = p.serving_size?.trim() || '1 serving';

  let basisAmount = 100;
  let basisUnit: BasisUnit = p.serving_quantity_unit === 'ml' ? 'ml' : 'g';
  let nutrients: Nutrients = {};
  let portions: Portion[] = hasServing ? [{ label: `1 serving (${servingLabel})`, amount: servingQty }] : [];

  const agg = p.nutrition?.aggregated_set;
  if (agg?.nutrients && Object.keys(agg.nutrients).length > 0) {
    nutrients = readSet(agg);
    if (agg.per === '100ml') basisUnit = 'ml';
    else if (agg.per === '100g') basisUnit = 'g';
  } else {
    // A label given only per serving, with a serving size nobody recorded in grams.
    const set = p.nutrition?.input_sets?.find((s) => s.per === 'serving' && s.source !== 'estimate' && s.preparation !== 'prepared');
    if (!set) return null;
    nutrients = readSet(set);
    if (set.per_quantity && set.per_quantity > 0 && (set.per_unit === 'g' || set.per_unit === 'ml')) {
      basisAmount = set.per_quantity;
      basisUnit = set.per_unit;
      portions = [{ label: `1 serving (${servingLabel})`, amount: set.per_quantity }];
    } else {
      basisAmount = 1;
      basisUnit = 'serving';
      portions = [];
    }
  }
  if (nutrients.kcal == null) return null;

  return {
    id: null, source: 'off', sourceId: barcode, barcode, name, detail: null,
    brand: p.brands?.split(',')[0]?.trim() || null, basisAmount, basisUnit, nutrients, portions, last: null,
  };
}

/** Null when the product is missing, or listed without a name or calories. */
export async function lookupOpenFoodFacts(barcode: string): Promise<Food | null> {
  const { body } = await getJson(`${API}${encodeURIComponent(barcode)}.json?fields=${FIELDS}`, { 'User-Agent': USER_AGENT });
  const product = (body as { product?: OffProduct } | null)?.product;
  return product ? parseOffProduct(product, barcode) : null;
}
