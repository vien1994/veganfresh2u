import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Field, Rule, Screen, T, TextButton } from '../components/ui';
import { saveFood } from '../db/foods';
import { printedBarcode } from '../domain/barcode';
import { today } from '../domain/dates';
import { defaultChoice, nutrientsFor, type Food, type Meal } from '../domain/food';
import { NUTRIENTS, type NutrientKey, type Nutrients } from '../domain/nutrients';
import { parseNumber } from '../domain/units';
import { useData } from '../lib/data';
import { getDraft, setDraft } from '../lib/handoff';
import { dataChanged } from '../lib/live';

// Same order as the US label, so the thumb follows the eye down the package.
const ON_LABEL: NutrientKey[] = ['fat', 'satFat', 'transFat', 'cholesterol', 'sodium', 'carbs', 'fiber', 'sugar', 'protein', 'vitD', 'calcium', 'iron', 'potassium'];
const REST = (Object.keys(NUTRIENTS) as NutrientKey[]).filter((k) => k !== 'kcal' && !ON_LABEL.includes(k));

export default function NewFood() {
  const router = useRouter();
  const { db } = useData();
  const params = useLocalSearchParams<{ barcode?: string; name?: string; fix?: string; day?: string; meal?: Meal }>();
  const [original] = useState<Food | null>(() => (params.fix ? getDraft()?.food ?? null : null));

  // Corrections start from one serving, as printed on the package.
  const [start] = useState(() => {
    if (!original) return { grams: '', values: {} as Partial<Record<NutrientKey, string>> };
    const serving = original.portions[0]?.amount ?? original.basisAmount;
    const n = nutrientsFor(original, serving);
    const text = (v: number) => String(+v.toFixed(v >= 10 ? 1 : 2));
    return {
      grams: original.basisUnit === 'serving' ? '' : text(serving),
      values: Object.fromEntries(Object.entries(n).map(([k, v]) => [k, text(v)])) as Partial<Record<NutrientKey, string>>,
    };
  });
  const [name, setName] = useState(original?.name ?? params.name ?? '');
  const [brand, setBrand] = useState(original?.brand ?? '');
  const [serving, setServing] = useState(original?.portions[0]?.label.match(/\((.+)\)$/)?.[1] ?? '');
  const [grams, setGrams] = useState(start.grams);
  const [values, setValues] = useState(start.values);
  const [more, setMore] = useState(false);
  const [checked, setChecked] = useState(false);
  const unit = original?.basisUnit === 'ml' ? 'ml' : 'g';

  const invalid = (text: string | undefined) => !!text?.trim() && parseNumber(text) == null;
  const errors = {
    name: name.trim() ? null : 'Give it a name.',
    kcal: values.kcal?.trim() ? (invalid(values.kcal) ? 'Enter a number.' : null) : 'Enter the calories for one serving.',
    grams: invalid(grams) || parseNumber(grams) === 0 ? 'Enter a number above zero, or leave it empty.' : null,
  };

  const save = async () => {
    setChecked(true);
    if (errors.name || errors.kcal || errors.grams || Object.values(values).some(invalid)) return;
    const nutrients: Nutrients = {};
    for (const [k, text] of Object.entries(values) as [NutrientKey, string][]) {
      const v = parseNumber(text);
      if (v != null) nutrients[k] = v;
    }
    const weight = parseNumber(grams);
    const label = `1 serving${serving.trim() ? ` (${serving.trim()})` : weight ? ` (${weight} ${unit})` : ''}`;
    const food: Food = {
      // Correcting your own food updates it. Correcting a downloaded one makes your own copy.
      id: original?.source === 'custom' ? original.id : null, source: 'custom', sourceId: null,
      barcode: params.barcode ?? original?.barcode ?? null, name: name.trim(), detail: null, brand: brand.trim() || null, nutrients, last: null,
      ...(weight ? { basisAmount: weight, basisUnit: unit, portions: [{ label, amount: weight }] } : { basisAmount: 1, basisUnit: 'serving', portions: serving.trim() ? [{ label, amount: 1 }] : [] }),
    };
    const id = await saveFood(db, food);
    dataChanged();
    setDraft({ food: { ...food, id }, day: params.day ?? today(), meal: params.meal ?? 'snacks' });
    router.replace('/log');
  };

  const nutrientField = (k: NutrientKey) => {
    const meta = NUTRIENTS[k];
    const bad = checked && invalid(values[k]);
    return (
      <View key={k}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4, paddingLeft: meta.parent ? 18 : 0 }}>
          <T v={meta.parent || meta.group !== 'macro' ? 'body' : 'strong'} style={{ flex: 1 }}>{meta.label}</T>
          <Field style={{ width: 132 }} accessibilityLabel={`${meta.label}, ${meta.unit}`} value={values[k] ?? ''} onChangeText={(v) => setValues((o) => ({ ...o, [k]: v }))}
            keyboardType="decimal-pad" suffix={meta.unit} error={bad ? 'Not a number' : null} inputStyle={{ textAlign: 'right' }} />
        </View>
        <Rule />
      </View>
    );
  };

  return (
    <Screen back title={original ? 'Correct this food' : 'Create a food'} footer={<Button label="Save food" onPress={() => void save()} />}>
      <View style={{ gap: 16, paddingTop: 4 }}>
        {params.barcode ? <T tone="soft">Barcode {printedBarcode(params.barcode)}</T> : null}
        <Field label="Name" value={name} onChangeText={setName} error={checked ? errors.name : null} autoCapitalize="sentences" autoFocus={!original} />
        <Field label="Brand (optional)" value={brand} onChangeText={setBrand} autoCapitalize="words" />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Field style={{ flex: 3 }} label="Serving size" value={serving} onChangeText={setServing} placeholder="2/3 cup" />
          <Field style={{ flex: 2 }} label="Weight" value={grams} onChangeText={setGrams} suffix={unit} keyboardType="decimal-pad" error={checked ? errors.grams : null} />
        </View>
      </View>
      <View style={{ marginTop: 24 }}>
        <Rule heavy />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
          <View style={{ flex: 1 }}>
            <T v="heading">Calories</T>
            <T v="small" tone={checked && errors.kcal ? 'bad' : 'soft'}>{checked && errors.kcal ? errors.kcal : 'All amounts are for one serving'}</T>
          </View>
          <Field style={{ width: 132 }} accessibilityLabel="Calories" value={values.kcal ?? ''} onChangeText={(v) => setValues((o) => ({ ...o, kcal: v }))} keyboardType="decimal-pad"
            inputStyle={{ textAlign: 'right', fontSize: 22, fontFamily: 'Archivo_800ExtraBold' }} />
        </View>
        <Rule />
        {ON_LABEL.map(nutrientField)}
        {more ? REST.map(nutrientField) : <TextButton label="More vitamins and minerals" onPress={() => setMore(true)} />}
        <T v="small" tone="soft" style={{ marginTop: 8 }}>Leave anything the label does not list empty. Empty means unknown, not zero.</T>
      </View>
    </Screen>
  );
}
