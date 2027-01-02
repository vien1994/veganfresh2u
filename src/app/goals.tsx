import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useOverlays } from '../components/overlays';
import { Button, Field, Row, Screen, Section, T, TextButton } from '../components/ui';
import { today } from '../domain/dates';
import { ageNow, defaultTarget, type NutritionTargets } from '../domain/goals';
import { NUTRIENTS, type NutrientKey } from '../domain/nutrients';
import { describeSchedule } from '../domain/schedule';
import { formatCount, formatWeight, parseNumber, toKg } from '../domain/units';
import { useData } from '../lib/data';

const MACROS: NutrientKey[] = ['protein', 'carbs', 'fat'];
const OTHERS = (Object.keys(NUTRIENTS) as NutrientKey[]).filter((k) => k !== 'kcal' && !MACROS.includes(k) && NUTRIENTS[k].dv != null);

export default function Goals() {
  const router = useRouter();
  const { settings, update } = useData();
  const { toast } = useOverlays();
  // Remounts with the new numbers after the body info is saved.
  return <Form key={JSON.stringify([settings.targets, settings.body])} settings={settings} update={update} done={() => { toast('Goals saved'); router.back(); }} openBody={() => router.push('/body')} openPlan={() => router.push('/plan')} />;
}

function Form({ settings, update, done, openBody, openPlan }: Pick<ReturnType<typeof useData>, 'settings' | 'update'> & { done: () => void; openBody: () => void; openPlan: () => void }) {
  const { unit, body, fromBody } = settings;
  const now = today();
  const [text, setText] = useState<Partial<Record<NutrientKey, string>>>(() => Object.fromEntries(Object.entries(settings.targets).map(([k, v]) => [k, String(v)])));
  const [weight, setWeight] = useState(settings.goalWeightKg ? formatWeight(settings.goalWeightKg, unit, 1) : '');
  const [all, setAll] = useState(false);
  const [checked, setChecked] = useState(false);

  const num = (k: NutrientKey) => parseNumber(text[k] ?? '');
  const bad = (s: string | undefined) => !!s?.trim() && !parseNumber(s);
  const fromMacros = 4 * (num('protein') ?? 0) + 4 * (num('carbs') ?? 0) + 9 * (num('fat') ?? 0);
  const kcal = num('kcal') ?? 0;
  const allMacros = MACROS.every((k) => num(k) != null);
  const mismatch = kcal > 0 && Math.abs(fromMacros - kcal) > Math.max(50, kcal * 0.05);

  const save = async () => {
    setChecked(true);
    if (OTHERS.some((k) => bad(text[k]))) setAll(true);
    if (bad(weight) || (['kcal', ...MACROS, ...OTHERS] as NutrientKey[]).some((k) => bad(text[k]))) return;
    const targets: NutritionTargets = {};
    for (const k of ['kcal' as const, ...MACROS, ...OTHERS]) { const v = num(k); if (v) targets[k] = v; }
    const w = parseNumber(weight);
    const sameMacros = (['kcal', ...MACROS] as NutrientKey[]).every((k) => targets[k] === settings.targets[k]);
    await update({ targets, fromBody: fromBody && sameMacros, goalWeightKg: w ? toKg(w, unit) : null });
    done();
  };
  const set = (k: NutrientKey) => (v: string) => setText((o) => ({ ...o, [k]: v }));

  return (
    <Screen back title="Goals" footer={<Button label="Save goals" onPress={() => void save()} />}>
      <Section title="Food, per day">
        <Button kind="secondary" icon="human-male-height" label={body ? 'Change body info' : 'Work it out from my body info'} onPress={openBody} />
        <Field style={{ marginTop: 16 }} label="Calories" value={text.kcal ?? ''} onChangeText={set('kcal')} keyboardType="number-pad" suffix="cal" error={checked && bad(text.kcal) ? 'Enter a number, or leave it empty.' : null} />
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
          {MACROS.map((k) => <Field key={k} style={{ flex: 1 }} label={k === 'carbs' ? 'Carbs' : k === 'fat' ? 'Fat' : 'Protein'} value={text[k] ?? ''} onChangeText={set(k)} keyboardType="number-pad" suffix="g" error={checked && bad(text[k]) ? 'Not a number' : null} />)}
        </View>
        <T v="small" tone="soft" style={{ marginTop: 8 }}>
          {!allMacros ? 'Leave any of these empty to track it without a goal.' : mismatch ? `These macros add up to ${formatCount(fromMacros)} calories, not ${formatCount(kcal)}.` : `Macros add up to ${formatCount(fromMacros)} calories.`}
        </T>
        <TextButton label={all ? 'Hide vitamins, minerals and limits' : 'Vitamins, minerals and limits'} onPress={() => setAll(!all)} />
        {all ? (
          <View>
            <T v="small" tone="soft" style={{ marginBottom: 8 }}>{body && ageNow(body, now) >= 19 ? 'Empty fields use the amount in grey, recommended for your age, sex and calories.' : `Empty fields use the FDA Daily Value, shown in grey.${body ? '' : ' Add your body info to fit them to you.'}`}</T>
            {OTHERS.some((k) => text[k]?.trim()) ? <TextButton label="Clear mine and use the defaults" onPress={() => setText((o) => ({ kcal: o.kcal, protein: o.protein, carbs: o.carbs, fat: o.fat }))} /> : null}
            {OTHERS.map((k) => (
              <View key={k}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 }}>
                  <T style={{ flex: 1 }}>{NUTRIENTS[k].label}{NUTRIENTS[k].kind === 'limit' ? <T tone="soft"> at most</T> : null}</T>
                  <Field style={{ width: 140 }} accessibilityLabel={NUTRIENTS[k].label} placeholder={String(defaultTarget(k, body, kcal || null, now))} value={text[k] ?? ''} onChangeText={set(k)} keyboardType="decimal-pad" suffix={NUTRIENTS[k].unit}
                    error={checked && bad(text[k]) ? 'Not a number' : null} inputStyle={{ textAlign: 'right' }} />
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </Section>
      <Section>
        <Row icon="calendar-check-outline" title="Workout schedule and goals" detail={settings.schedule ? describeSchedule(settings.schedule) : 'Not set yet'} onPress={openPlan} />
      </Section>
      <Section title="Body weight">
        <Field label="Target (optional)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" suffix={unit} error={checked && bad(weight) ? 'Enter a number, or leave it empty.' : null} />
      </Section>
    </Screen>
  );
}
