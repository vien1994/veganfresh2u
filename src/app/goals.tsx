import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useOverlays } from '../components/overlays';
import { Button, Choices, Field, Rule, Screen, Section, T, TextButton } from '../components/ui';
import type { NutritionTargets } from '../domain/goals';
import { NUTRIENTS, type NutrientKey } from '../domain/nutrients';
import { formatCount, formatWeight, parseNumber, toKg } from '../domain/units';
import { useData } from '../lib/data';

const MACROS: NutrientKey[] = ['protein', 'carbs', 'fat'];
const OTHERS = (Object.keys(NUTRIENTS) as NutrientKey[]).filter((k) => k !== 'kcal' && !MACROS.includes(k) && NUTRIENTS[k].dv != null);

export default function Goals() {
  const router = useRouter();
  const { settings, update } = useData();
  const { toast } = useOverlays();
  // Remounts with the new numbers after the calculator saves.
  return <Form key={JSON.stringify(settings.targets)} settings={settings} update={update} done={() => { toast('Goals saved'); router.back(); }} calculate={() => router.push('/calculator')} />;
}

function Form({ settings, update, done, calculate }: Pick<ReturnType<typeof useData>, 'settings' | 'update'> & { done: () => void; calculate: () => void }) {
  const { unit } = settings;
  const [text, setText] = useState<Partial<Record<NutrientKey, string>>>(() => Object.fromEntries(Object.entries(settings.targets).map(([k, v]) => [k, String(v)])));
  const [perWeek, setPerWeek] = useState(settings.workoutsPerWeek);
  const [weight, setWeight] = useState(settings.goalWeightKg ? formatWeight(settings.goalWeightKg, unit, 1) : '');
  const [all, setAll] = useState(false);
  const [checked, setChecked] = useState(false);

  const num = (k: NutrientKey) => parseNumber(text[k] ?? '');
  const required = (k: NutrientKey) => (num(k) ? null : 'Enter a number.');
  const optionalBad = (s: string | undefined) => !!s?.trim() && !parseNumber(s);
  const fromMacros = 4 * (num('protein') ?? 0) + 4 * (num('carbs') ?? 0) + 9 * (num('fat') ?? 0);
  const kcal = num('kcal') ?? 0;
  const mismatch = kcal > 0 && Math.abs(fromMacros - kcal) > Math.max(50, kcal * 0.05);

  const save = async () => {
    setChecked(true);
    if (required('kcal') || MACROS.some(required) || OTHERS.some((k) => optionalBad(text[k])) || optionalBad(weight)) { if (OTHERS.some((k) => optionalBad(text[k]))) setAll(true); return; }
    const targets: NutritionTargets = {};
    for (const k of ['kcal' as const, ...MACROS, ...OTHERS]) { const v = num(k); if (v) targets[k] = v; }
    const w = parseNumber(weight);
    await update({ targets, workoutsPerWeek: perWeek, goalWeightKg: w ? toKg(w, unit) : null, goalsSet: true });
    done();
  };
  const set = (k: NutrientKey) => (v: string) => setText((o) => ({ ...o, [k]: v }));

  return (
    <Screen back title="Goals" footer={<Button label="Save goals" onPress={() => void save()} />}>
      <Section title="Food, per day" style={{ marginTop: 4 }}>
        <Button kind="secondary" icon="calculator-variant-outline" label="Calculate for me" onPress={calculate} />
        <Field style={{ marginTop: 16 }} label="Calories" value={text.kcal ?? ''} onChangeText={set('kcal')} keyboardType="number-pad" suffix="cal" error={checked ? required('kcal') : null} />
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
          {MACROS.map((k) => <Field key={k} style={{ flex: 1 }} label={k === 'carbs' ? 'Carbs' : k === 'fat' ? 'Fat' : 'Protein'} value={text[k] ?? ''} onChangeText={set(k)} keyboardType="number-pad" suffix="g" error={checked ? required(k) : null} />)}
        </View>
        <T v="small" tone="soft" style={{ marginTop: 8 }}>
          {mismatch ? `These macros add up to ${formatCount(fromMacros)} calories, not ${formatCount(kcal)}.` : `Macros add up to ${formatCount(fromMacros)} calories.`}
        </T>
        <TextButton label={all ? 'Hide vitamins, minerals and limits' : 'Vitamins, minerals and limits'} onPress={() => setAll(!all)} />
        {all ? (
          <View>
            <T v="small" tone="soft" style={{ marginBottom: 8 }}>Empty fields use the FDA Daily Value, shown in grey.</T>
            {OTHERS.map((k) => (
              <View key={k}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 }}>
                  <T style={{ flex: 1 }}>{NUTRIENTS[k].label}{NUTRIENTS[k].kind === 'limit' ? <T tone="soft"> at most</T> : null}</T>
                  <Field style={{ width: 140 }} accessibilityLabel={NUTRIENTS[k].label} placeholder={String(NUTRIENTS[k].dv)} value={text[k] ?? ''} onChangeText={set(k)} keyboardType="decimal-pad" suffix={NUTRIENTS[k].unit}
                    error={checked && optionalBad(text[k]) ? 'Not a number' : null} inputStyle={{ textAlign: 'right' }} />
                </View>
                <Rule />
              </View>
            ))}
          </View>
        ) : null}
      </Section>
      <Section title="Workouts per week">
        <Choices wrap label="Workouts per week" value={perWeek} onChange={setPerWeek} options={[1, 2, 3, 4, 5, 6, 7].map((n) => ({ key: n, label: String(n) }))} />
        <T v="small" tone="soft">To aim for a weight on one lift, open the exercise from Progress.</T>
      </Section>
      <Section title="Body weight">
        <Field label="Target (optional)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" suffix={unit} error={checked && optionalBad(weight) ? 'Enter a number, or leave it empty.' : null} />
      </Section>
    </Screen>
  );
}
