import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useOverlays } from '../components/overlays';
import { Button, Choices, Field, Screen, Section, T, TextButton } from '../components/ui';
import { latestBodyWeight, setBodyWeight } from '../db/settings';
import { today } from '../domain/dates';
import { ageNow, defaultTarget, suggestFor, type Activity, type Body, type Sex } from '../domain/goals';
import { formatAmount, NUTRIENTS, type NutrientKey } from '../domain/nutrients';
import { formatCount, formatWeight, parseNumber, toKg } from '../domain/units';
import { useData } from '../lib/data';
import { useLive } from '../lib/live';

const RATES = [
  { key: -0.45, lb: 'Lose 1 lb a week', kg: 'Lose 0.45 kg a week' }, { key: -0.225, lb: 'Lose ½ lb a week', kg: 'Lose 0.2 kg a week' },
  { key: 0, lb: 'Stay the same', kg: 'Stay the same' }, { key: 0.115, lb: 'Gain ¼ lb a week', kg: 'Gain 0.1 kg a week' }, { key: 0.225, lb: 'Gain ½ lb a week', kg: 'Gain 0.2 kg a week' },
];
const ACTIVITY: { key: Activity; label: string }[] = [
  { key: 'sedentary', label: 'Mostly sitting' }, { key: 'light', label: 'Train 1–3 days' }, { key: 'moderate', label: 'Train 3–5 days' }, { key: 'high', label: 'Train 6–7 days' },
];

/** The ones that move most with sex, age and calories. */
const SAMPLES: NutrientKey[] = ['fiber', 'iron', 'magnesium', 'calcium', 'zinc', 'vitA'];

/** Body info, kept so goals can be worked out again. Weight is read from the weigh-ins and saved there. */
export default function BodyInfo() {
  const router = useRouter();
  const { db, settings, update } = useData();
  const { toast } = useOverlays();
  const { unit, body: saved } = settings;
  const now = today();
  const savedInches = saved ? Math.round(saved.heightCm / 2.54 * 2) / 2 : 0;
  const [sex, setSex] = useState<Sex | null>(saved?.sex ?? null);
  const [age, setAge] = useState(saved ? String(ageNow(saved, now)) : '');
  const [height, setHeight] = useState(!saved ? '' : unit === 'lb' ? String(Math.floor(savedInches / 12)) : String(Math.round(saved.heightCm)));
  const [inches, setInches] = useState(saved ? String(savedInches % 12) : '');
  const [weight, setWeight] = useState<string | null>(null);
  const [activity, setActivity] = useState<Activity>(saved?.activity ?? 'moderate');
  const [rate, setRate] = useState(saved?.kgPerWeek ?? 0);
  const latest = useLive(() => latestBodyWeight(db), [db]);
  const weightText = weight ?? (latest ? formatWeight(latest.kg, unit, 1) : '');

  const years = parseNumber(age);
  const w = parseNumber(weightText);
  const h = parseNumber(height);
  const cm = h == null ? null : unit === 'lb' ? (h * 12 + (parseNumber(inches) ?? 0)) * 2.54 : h;
  const kg = w == null ? null : toKg(w, unit);
  const adult = years != null && years >= 18 && years <= 100;
  const ok = sex != null && adult && cm != null && cm >= 120 && cm <= 230 && kg != null && kg >= 35 && kg <= 300;
  // An age left as it was keeps its own start day, or its birthday would move every time this is saved.
  const body: Body | null = !ok ? null : {
    sex, heightCm: cm, activity, kgPerWeek: rate, ...(saved && ageNow(saved, now) === years ? { age: saved.age, ageOn: saved.ageOn } : { age: years, ageOn: now }),
  };
  const s = body && kg != null ? suggestFor(body, kg, now) : null;
  // Numbers somebody typed are theirs, so replacing them has to be their choice.
  const typedOwn = (['kcal', 'protein', 'carbs', 'fat'] as const).some((k) => settings.targets[k] != null) && !settings.fromBody;
  const save = async (useGoals: boolean) => {
    if (!body || !s || kg == null) return;
    if (weight != null && (!latest || Math.abs(latest.kg - kg) > 0.01)) await setBodyWeight(db, now, kg);
    await update({ body, ...(useGoals ? { targets: { ...settings.targets, ...s.targets }, fromBody: true } : {}) });
    toast(useGoals ? 'Goals updated' : 'Body info saved');
    router.back();
  };

  return (
    <Screen back title="Body info" footer={(
      <View style={{ gap: 4 }}>
        <Button label={typedOwn ? 'Save and use these goals' : 'Save'} disabled={!s} onPress={() => void save(true)} />
        {typedOwn && s ? <TextButton label="Save, but keep my calories and macros" onPress={() => void save(false)} style={{ alignSelf: 'center' }} /> : null}
      </View>
    )}>
      <View style={{ gap: 14 }}>
        <View>
          <T v="smallStrong">Sex</T>
          <Choices label="Sex" value={sex} onChange={setSex} options={[{ key: 'male', label: 'Male' }, { key: 'female', label: 'Female' }]} />
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Field style={{ flex: 1 }} label="Age" value={age} onChangeText={setAge} keyboardType="number-pad" />
          {unit === 'lb' ? (
            <>
              <Field style={{ flex: 1 }} label="Height" suffix="ft" value={height} onChangeText={setHeight} keyboardType="number-pad" />
              <Field style={{ flex: 1 }} label=" " accessibilityLabel="Height, inches" suffix="in" value={inches} onChangeText={setInches} keyboardType="decimal-pad" />
            </>
          ) : <Field style={{ flex: 2 }} label="Height" suffix="cm" value={height} onChangeText={setHeight} keyboardType="decimal-pad" />}
        </View>
        {years != null && years >= 1 && age.length > 1 && !adult ? <T v="small" tone="bad">This formula is for adults. Under 18, ask a doctor or dietitian for a target.</T> : null}
        <Field label="Weight" suffix={unit} value={weightText} onChangeText={setWeight} keyboardType="decimal-pad" />
        <View>
          <T v="smallStrong">Activity</T>
          <Choices wrap label="Activity" value={activity} onChange={setActivity} options={ACTIVITY} />
        </View>
        <View>
          <T v="smallStrong">Goal</T>
          <Choices wrap label="Goal" value={rate} onChange={setRate} options={RATES.map((r) => ({ key: r.key, label: r[unit] }))} />
        </View>
      </View>
      <Section>
        {s ? (
          <View style={{ paddingTop: 10, gap: 4 }}>
            <T v="title">{formatCount(s.targets.kcal)} calories a day</T>
            <T v="strong">{s.targets.protein} g protein, {s.targets.carbs} g carbs, {s.targets.fat} g fat</T>
            <T tone="soft">You burn about {formatCount(s.maintenance)} a day.{s.raisedToMinimum ? ' That goal would need fewer calories than is safe without a doctor, so this stops at the usual minimum. Expect to lose more slowly.' : ''}</T>
            <T v="strong" style={{ marginTop: 10 }}>{years != null && years >= 19 ? 'Vitamins, minerals and fiber for your age and sex' : 'Vitamins and minerals use the FDA Daily Values'}</T>
            <T tone="soft">{SAMPLES.map((n) => `${NUTRIENTS[n].label.replace('Dietary fiber', 'Fiber')} ${formatAmount(defaultTarget(n, body, s.targets.kcal, now) ?? 0, NUTRIENTS[n].unit)}`).join(', ')}, and the rest under Goals. Any you typed yourself stay.</T>
            <T v="small" tone="soft" style={{ marginTop: 10 }}>Calories are an estimate from the Mifflin-St Jeor equation, so they can be off for you. Vitamins and minerals are the National Academies’ recommended intakes for healthy adults. If you are pregnant, breastfeeding or have a medical condition, set goals with your doctor.</T>
          </View>
        ) : <T tone="soft" style={{ paddingTop: 12 }}>Fill in sex, age, height and weight to see your goals.</T>}
      </Section>
    </Screen>
  );
}
