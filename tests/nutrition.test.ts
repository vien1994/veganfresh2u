/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { checkDigit, expandUpcE, normalizeBarcode, sameBarcode, usdaBarcodeForms } from '../src/domain/barcode';
import { defaultChoice, describeAmount, nutrientsFor, portionsFor, type Food } from '../src/domain/food';
import { ageNow, defaultTarget, resolveGoals, restingKcal, suggestFor, suggestTargets, type Body } from '../src/domain/goals';
import { caloriesLookWrong, formatAmount, NUTRIENT_KEYS, sumNutrients } from '../src/domain/nutrients';
import { parseOffProduct } from '../src/api/openFoodFacts';
import { parseFdcFood } from '../src/api/usda';
import { parseNumber } from '../src/domain/units';

describe('barcodes', () => {
  it('computes GS1 check digits', () => {
    expect(checkDigit('03600029145')).toBe('2'); // UPC-A 036000291452
    expect(checkDigit('400638133393')).toBe('1'); // EAN-13 4006381333931
  });
  it('gives one form to the same product however it is read', () => {
    expect(normalizeBarcode('036000291452', 'upc_a')).toBe('0036000291452');
    expect(normalizeBarcode('0036000291452', 'ean13')).toBe('0036000291452');
    expect(normalizeBarcode('00036000291452')).toBe('0036000291452');
    expect(normalizeBarcode('0 36000 29145 2')).toBe('0036000291452');
  });
  it('expands UPC-E', () => {
    expect(expandUpcE('04252614')).toBe('042100005264');
    expect(normalizeBarcode('04252614', 'upc_e')).toBe('0042100005264');
  });
  it('rejects misreads and non-product codes', () => {
    expect(normalizeBarcode('036000291453')).toBeNull();
    expect(normalizeBarcode('https://example.com')).toBeNull();
    expect(normalizeBarcode('12345')).toBeNull();
  });
  it('covers the forms USDA may store', () => {
    expect(usdaBarcodeForms('0036000291452')).toEqual(['0036000291452', '00036000291452', '036000291452', '36000291452']);
    expect(sameBarcode('036000291452', '0036000291452')).toBe(true);
  });
});

describe('nutrients', () => {
  it('keeps the database column order in step with the app', () => {
    const script = readFileSync('scripts/build-foods-db.py', 'utf8');
    const block = script.slice(script.indexOf('NUTRIENTS = ['), script.indexOf('# Everyday foods'));
    expect([...block.matchAll(/\("(\w+)", (?:\d+|None)\)/g)].map((m) => m[1])).toEqual([...NUTRIENT_KEYS]);
  });
  it('counts how many foods reported a nutrient instead of assuming zero', () => {
    const s = sumNutrients([{ kcal: 100, iron: 2 }, { kcal: 50 }]);
    expect(s.totals).toEqual({ kcal: 150, iron: 2 });
    expect(s.reported.iron).toBe(1);
    expect(s.totals.zinc).toBeUndefined();
  });
  it('flags calories that contradict the macros', () => {
    expect(caloriesLookWrong({ kcal: 165, protein: 31, carbs: 0, fat: 3.6 })).toBe(false);
    expect(caloriesLookWrong({ kcal: 1650, protein: 31, carbs: 0, fat: 3.6 })).toBe(true);
    expect(caloriesLookWrong({ kcal: 15, protein: 0, carbs: 9, fat: 0 })).toBe(false);
  });
  it('formats amounts to a readable precision', () => {
    expect(formatAmount(1234.5, 'mg')).toBe('1235 mg');
    expect(formatAmount(0.456, 'mg')).toBe('0.46 mg');
    expect(formatAmount(3.04, 'g')).toBe('3 g');
  });
});

const base: Food = {
  id: null, source: 'usda', sourceId: '1', barcode: null, name: 'Egg', detail: null, brand: null,
  basisAmount: 100, basisUnit: 'g', nutrients: { kcal: 143, protein: 12.56 }, portions: [{ label: '1 large', amount: 50 }], last: null,
};

describe('portions', () => {
  it('offers household measures first, then weight', () => {
    expect(portionsFor(base).map((p) => p.label)).toEqual(['1 large', 'g', 'oz']);
    expect(nutrientsFor(base, 2 * 50).kcal).toBeCloseTo(143);
  });
  it('defaults to what was logged last time', () => {
    expect(defaultChoice(base)).toMatchObject({ quantity: 1, portion: { label: '1 large' } });
    expect(defaultChoice({ ...base, last: { portion: 'g', quantity: 120 } })).toMatchObject({ quantity: 120, portion: { label: 'g' } });
  });
  it('reads naturally', () => {
    expect(describeAmount(2, '1 large')).toBe('2 large');
    expect(describeAmount(150, 'g')).toBe('150 g');
    expect(describeAmount(1.5, '.33 cup')).toBe('1.5 × .33 cup');
  });
});

describe('Open Food Facts', () => {
  // Shape from tests/integration/expected_test_results/api_v3_product_read in openfoodfacts-server.
  const product = {
    product_name: 'Test bar', brands: 'Acme,Other', serving_size: '10 g', serving_quantity: 10, serving_quantity_unit: 'g',
    nutrition: { aggregated_set: { per: '100g', preparation: 'as_sold', nutrients: {
      'energy-kcal': { unit: 'kcal', value: 140.5, source: 'packaging' }, 'energy-kj': { unit: 'kJ', value: 400, source: 'packaging' },
      proteins: { unit: 'g', value: 4.5, source: 'packaging' }, fat: { unit: 'g', value: 8.5, source: 'packaging' },
      sodium: { unit: 'g', value: 0.02008, source: 'packaging' }, 'vitamin-d': { unit: 'g', value: 0.000005, source: 'packaging' },
      iron: { unit: 'g', value: 0.0081, source: 'packaging' }, fiber: { unit: 'g', value: 2, source: 'estimate' },
    } } },
  };
  it('converts grams to the units on a label and drops guessed values', () => {
    const f = parseOffProduct(product, '0036000291452')!;
    expect(f).toMatchObject({ brand: 'Acme', basisAmount: 100, basisUnit: 'g', portions: [{ label: '1 serving (10 g)', amount: 10 }] });
    expect(f.nutrients.kcal).toBe(140.5);
    expect(f.nutrients.sodium).toBeCloseTo(20.08);
    expect(f.nutrients.vitD).toBeCloseTo(5);
    expect(f.nutrients.iron).toBeCloseTo(8.1);
    expect(f.nutrients.fiber).toBeUndefined();
  });
  it('falls back from kJ, and to label servings when no weight is known', () => {
    const f = parseOffProduct({ product_name: 'X', nutrition: { input_sets: [{ per: 'serving', source: 'packaging', nutrients: { 'energy-kj': { unit: 'kJ', value: 418.4 } } }] } }, '1')!;
    expect(f.basisUnit).toBe('serving');
    expect(f.nutrients.kcal).toBeCloseTo(100);
  });
  it('treats a product without calories as not found', () => {
    expect(parseOffProduct({ product_name: 'X', nutrition: {} }, '1')).toBeNull();
    expect(parseOffProduct({ ...product, product_name: '' }, '1')).toBeNull();
  });
});

describe('USDA branded foods', () => {
  it('reads serving, brand and vitamin D in IU', () => {
    const f = parseFdcFood({
      fdcId: 1, description: 'WHOLE GRAIN OAT CEREAL', brandOwner: 'ACME MILLS INC.', servingSize: 39, servingSizeUnit: 'GRM', householdServingFullText: '1.5 cup',
      foodNutrients: [{ nutrientId: 1008, value: 359 }, { nutrientId: 1110, value: 400 }, { nutrientId: 1093, value: 487 }],
    }, '0016000275287')!;
    expect(f).toMatchObject({ name: 'Whole Grain Oat Cereal', brand: 'Acme Mills Inc.', basisUnit: 'g', portions: [{ label: '1 serving (1.5 cup, 39 g)', amount: 39 }] });
    expect(f.nutrients).toEqual({ kcal: 359, sodium: 487, vitD: 10 });
  });
});

describe('calorie targets', () => {
  const man = { sex: 'male', age: 30, heightCm: 180, weightKg: 80, activity: 'moderate', kgPerWeek: 0 } as const;
  it('matches Mifflin-St Jeor by hand', () => {
    expect(restingKcal(man)).toBe(10 * 80 + 6.25 * 180 - 5 * 30 + 5); // 1780
    expect(suggestTargets(man).maintenance).toBe(2760);
  });
  it('macros add up to the calories', () => {
    const { targets: t } = suggestTargets({ ...man, kgPerWeek: -0.45 });
    expect(Math.abs(t.protein * 4 + t.carbs * 4 + t.fat * 9 - t.kcal)).toBeLessThanOrEqual(4);
    expect(t.protein).toBe(145);
  });
  it('never suggests below the minimum', () => {
    const s = suggestTargets({ sex: 'female', age: 60, heightCm: 152, weightKg: 50, activity: 'sedentary', kgPerWeek: -0.7 });
    expect(s.targets.kcal).toBe(1200);
    expect(s.raisedToMinimum).toBe(true);
  });
});

describe('goals from body info', () => {
  const now = '2027-01-01';
  const body = (sex: 'male' | 'female', age: number): Body => ({ sex, age, ageOn: now, heightCm: 175, activity: 'moderate', kgPerWeek: 0 });
  const forBody = (k: Parameters<typeof defaultTarget>[0], sex: 'male' | 'female', age: number) => defaultTarget(k, body(sex, age), 2500, now);

  it('uses the recommended intake for sex and age', () => {
    // National Academies, Dietary Reference Intakes, 2019 summary tables.
    expect([30, 31, 51, 71].map((a) => forBody('magnesium', 'male', a))).toEqual([400, 420, 420, 420]);
    expect([30, 31, 51, 71].map((a) => forBody('iron', 'female', a))).toEqual([18, 18, 8, 8]);
    expect([50, 51].map((a) => forBody('calcium', 'female', a))).toEqual([1000, 1200]);
    expect([70, 71].map((a) => forBody('vitD', 'male', a))).toEqual([15, 20]);
    expect(forBody('iron', 'male', 30)).toBe(8);
  });
  it('scales fiber and saturated fat with calories, and keeps fixed limits fixed', () => {
    expect(forBody('fiber', 'male', 30)).toBe(35);
    expect(forBody('satFat', 'male', 30)).toBe(25);
    expect(forBody('sodium', 'male', 30)).toBe(2300);
    expect(forBody('sugar', 'male', 30)).toBeNull();
  });
  it('falls back to FDA Daily Values without body info, or below 19', () => {
    expect(defaultTarget('iron', null, 2500, now)).toBe(18);
    expect(forBody('calcium', 'male', 18)).toBe(1300);
  });
  it('covers every vitamin and mineral', () => {
    for (const k of NUTRIENT_KEYS) expect(defaultTarget(k, body('female', 40), 2000, now) == null).toBe(defaultTarget(k, null, 2000, now) == null);
  });
  it('lets what was typed win', () => {
    const g = resolveGoals({ kcal: 2500, protein: 150, iron: 27 }, body('male', 30), now);
    expect(g).toMatchObject({ kcal: 2500, protein: 150, iron: 27, zinc: 11, fiber: 35 });
  });
  it('sets no calories or macros on its own', () => {
    const g = resolveGoals({}, body('male', 30), now);
    expect([g.kcal, g.protein, g.carbs, g.fat]).toEqual([undefined, undefined, undefined, undefined]);
    expect(g.iron).toBe(8);
  });
  it('keeps counting birthdays', () => {
    const b = { age: 30, ageOn: '2027-01-01' };
    expect([ageNow(b, '2027-12-30'), ageNow(b, '2028-01-02'), ageNow(b, '2047-01-02')]).toEqual([30, 31, 50]);
    expect(suggestFor(body('male', 30), 80, '2037-01-02').maintenance).toBeLessThan(suggestFor(body('male', 30), 80, now).maintenance);
  });
});

it('parses typed numbers', () => {
  expect(parseNumber('82,5')).toBe(82.5);
  expect(parseNumber('.5')).toBe(0.5);
  expect(parseNumber('5.')).toBe(5);
  for (const bad of ['', '-3', 'abc', '1.2.3']) expect(parseNumber(bad)).toBeNull();
});
