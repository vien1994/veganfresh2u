import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useOverlays } from '../components/overlays';
import { Button, Choices, Field, Screen, Section, T } from '../components/ui';
import { latestBodyWeight } from '../db/settings';
import { suggestTargets, type Activity, type Sex } from '../domain/goals';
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

export default function Calculator() {
  const router = useRouter();
  const { db, settings, update } = useData();
  const { toast } = useOverlays();
  const { unit } = settings;
  const [sex, setSex] = useState<Sex>('male');
  const [age, setAge] = useState('');
  const [height, setHeight] = useState('');
  const [inches, setInches] = useState('');
  const [weight, setWeight] = useState<string | null>(null);
  const [activity, setActivity] = useState<Activity>('moderate');
  const [rate, setRate] = useState(0);
  const latest = useLive(() => latestBodyWeight(db), [db]);
  const weightText = weight ?? (latest ? formatWeight(latest.kg, unit, 1) : '');

  const years = parseNumber(age);
  const w = parseNumber(weightText);
  const h = parseNumber(height);
  const cm = h == null ? null : unit === 'lb' ? (h * 12 + (parseNumber(inches) ?? 0)) * 2.54 : h;
  const kg = w == null ? null : toKg(w, unit);
  const adult = years != null && years >= 18 && years <= 100;
  const ok = adult && cm != null && cm >= 120 && cm <= 230 && kg != null && kg >= 35 && kg <= 300;
  const s = ok ? suggestTargets({ sex, age: years, heightCm: cm, weightKg: kg, activity, kgPerWeek: rate }) : null;

  return (
    <Screen back title="Calculate goals" footer={<Button label="Use these goals" disabled={!s} onPress={() => { if (s) void update({ targets: { ...settings.targets, ...s.targets }, goalsSet: true }).then(() => { toast('Goals updated'); router.back(); }); }} />}>
      <View style={{ gap: 14 }}>
        <View>
          <T v="smallStrong">Formula</T>
          <Choices label="Formula" value={sex} onChange={setSex} options={[{ key: 'male', label: 'Male' }, { key: 'female', label: 'Female' }]} />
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
            <T v="small" tone="soft" style={{ marginTop: 6 }}>An estimate from the Mifflin-St Jeor equation. Check it against your weight trend after 2 to 3 weeks and adjust. If you are pregnant or have a medical condition, set goals with your doctor.</T>
          </View>
        ) : <T tone="soft" style={{ paddingTop: 12 }}>Fill in age, height and weight to see your numbers.</T>}
      </Section>
    </Screen>
  );
}
