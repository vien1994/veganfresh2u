import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { today } from '../domain/dates';
import { defaultTarget, MIN_KCAL, nearestPace, paces, PROTEIN_PER_KG, type Activity, type Aim, type Sex } from '../domain/goals';
import { formatAmount, NUTRIENTS, type NutrientKey } from '../domain/nutrients';
import { formatCount } from '../domain/units';
import type { BodyForm } from '../lib/useBodyForm';
import { useQuiet, useTheme } from '../theme';
import { Button, Choices, Field, Icon, T, type IconName } from './ui';

/** One answer out of a few, big enough to explain itself. */
export function Option({ icon, title, detail, on, disabled, onPress }: { icon?: IconName; title: string; detail?: string; on?: boolean; disabled?: boolean; onPress: () => void }) {
  const t = useTheme();
  const quiet = useQuiet();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: !!on, disabled: !!disabled }} accessibilityLabel={detail ? `${title}. ${detail}` : title} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 64, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: 2, borderColor: on ? t.accent : 'transparent', backgroundColor: on ? t.accentWell : quiet, opacity: disabled ? 0.55 : pressed ? 0.6 : 1 })}>
      {icon ? <Icon name={icon} color={on ? t.accentInk : t.ink} /> : null}
      <View style={{ flex: 1 }}>
        <T v="strong">{title}</T>
        {detail ? <T v="small" tone="soft">{detail}</T> : null}
      </View>
    </Pressable>
  );
}
export const Options = ({ label, children }: { label: string; children: ReactNode }) => <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ gap: 8 }}>{children}</View>;

export function AboutYou({ form: f, checked }: { form: BodyForm; checked: boolean }) {
  const error = (k: keyof BodyForm['problems']) => (checked ? f.problems[k] : null);
  // A typed age under the limit cannot become right, so say so at once.
  const young = f.age.length > 1 && f.problems.age?.startsWith('These') ? f.problems.age : error('age');
  return (
    <View style={{ gap: 14 }}>
      <View>
        <T v="smallStrong">Sex</T>
        <Choices label="Sex" value={f.sex} onChange={(v: Sex) => f.setSex(v)} options={[{ key: 'male', label: 'Male' }, { key: 'female', label: 'Female' }]} />
        {error('sex') ? <T v="small" tone="bad">{error('sex')}</T> : null}
      </View>
      <View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Field style={{ flex: 1 }} label="Age" value={f.age} onChangeText={f.setAge} keyboardType="number-pad" />
          {f.unit === 'lb' ? (
            <>
              <Field style={{ flex: 1 }} label="Height" suffix="ft" value={f.height} onChangeText={f.setHeight} keyboardType="number-pad" />
              <Field style={{ flex: 1 }} label=" " accessibilityLabel="Height, inches" suffix="in" value={f.inches} onChangeText={f.setInches} keyboardType="decimal-pad" />
            </>
          ) : <Field style={{ flex: 2 }} label="Height" suffix="cm" value={f.height} onChangeText={f.setHeight} keyboardType="decimal-pad" />}
        </View>
        {[young, error('height')].filter(Boolean).map((e) => <T key={e} v="small" tone="bad" style={{ marginTop: 4, marginLeft: 4 }}>{e}</T>)}
      </View>
      <Field label="Weight" suffix={f.unit} value={f.weightText} onChangeText={f.setWeight} keyboardType="decimal-pad" error={error('weight')} />
    </View>
  );
}

// Worded after the examples Health Canada gives for each level of these equations.
const ACTIVITY: { key: Activity; icon: IconName; title: string; detail: string }[] = [
  { key: 'inactive', icon: 'seat-outline', title: 'Mostly sitting', detail: 'Desk job, with a few workouts a week at most' },
  { key: 'low', icon: 'walk', title: 'Somewhat active', detail: 'About an hour of walking a day, or a workout most days' },
  { key: 'active', icon: 'bike', title: 'Active', detail: 'About 2 hours of exercise a day, or a job that keeps you moving' },
  { key: 'very', icon: 'run', title: 'Very active', detail: 'Hard physical work, or 2 hours of hard training a day' },
];
export const ActivityOptions = ({ value, onPick }: { value: Activity | null; onPick: (a: Activity) => void }) => (
  <Options label="Activity">{ACTIVITY.map((a) => <Option key={a.key} icon={a.icon} title={a.title} detail={a.detail} on={value === a.key} onPress={() => onPick(a.key)} />)}</Options>
);

const AIMS: { key: Aim; icon: IconName; title: string; detail: string }[] = [
  { key: 'lose', icon: 'trending-down', title: 'Lose weight', detail: 'Eat less than you burn, with enough protein to keep muscle' },
  { key: 'gain', icon: 'arm-flex-outline', title: 'Gain muscle', detail: 'Eat a little more than you burn, with protein to build on' },
  { key: 'maintain', icon: 'scale-balance', title: 'Stay the same weight', detail: 'Eat about what you burn' },
];
export const AimOptions = ({ value, onPick, children }: { value: Aim | null; onPick: (a: Aim) => void; children?: ReactNode }) => (
  <Options label="Goal">{AIMS.map((a) => <Option key={a.key} icon={a.icon} title={a.title} detail={a.detail} on={value === a.key} onPress={() => onPick(a.key)} />)}{children}</Options>
);

/** Every speed with the calories it takes. Ones that would need too few stay visible but cannot be picked. */
export function PaceOptions({ form: f, onPick, onOther }: { form: BodyForm; onPick: (kgPerWeek: number) => void; /** Offers a way out when no speed is safe. */ onOther?: () => void }) {
  if (!f.about || !f.activity || !f.aim || f.aim === 'maintain') return null;
  const other = onOther ? <Button kind="secondary" label="Pick another goal" onPress={onOther} style={{ marginTop: 6 }} /> : null;
  if (f.aim === 'lose' && f.thin) {
    return (
      <View style={{ gap: 10 }}>
        <T>Your weight is already under the healthy range for your height, so Tare won’t set a goal for losing more. If you want to change your weight, a doctor can help you do it safely.</T>
        {other}
      </View>
    );
  }
  const { aim } = f;
  const list = paces({ ...f.about, activity: f.activity }, aim, f.unit);
  const on = nearestPace(list, f.rate);
  const min = formatCount(MIN_KCAL[f.about.sex]);
  return (
    <View style={{ gap: 10 }}>
      <Options label="Speed">
        {list.map((p) => (
          <Option key={p.label} title={`${p.label} a week`} on={on === p} disabled={p.tooLow} onPress={() => onPick(p.kgPerWeek)}
            detail={p.tooLow ? `Needs under ${min} calories a day. Only with a doctor.` : `${formatCount(p.kcal)} calories a day${p.quick ? (aim === 'lose' ? '. Fast for your size, so you’d lose more muscle too.' : '. Fast for your size, so more of it is fat.') : ''}`} />
        ))}
      </Options>
      {list.every((p) => p.tooLow) ? <><T tone="soft">At your size and activity, even the slowest takes too few calories to be safe on your own. A doctor can help you plan it.</T>{other}</> : null}
    </View>
  );
}

/** The ones that move most with sex, age and calories. */
const SAMPLES: NutrientKey[] = ['fiber', 'iron', 'magnesium', 'calcium'];

/** The goals, and how they came about. */
export function GoalResult({ form: f }: { form: BodyForm }) {
  const t = useTheme();
  const { goals: g, body, aim } = f;
  if (!g || !body || !aim) return null;
  const now = today(), change = g.targets.kcal - g.maintenance;
  const perKg = PROTEIN_PER_KG[aim], protein = f.unit === 'lb' ? `${+(perKg * 0.4536).toFixed(1)} g per pound` : `${perKg} g per kg`;
  const capped = g.targets.protein < perKg * f.about!.weightKg - 5;
  return (
    <View style={{ gap: 12 }}>
      <View accessible>
        <T v="hero">{formatCount(g.targets.kcal)}</T>
        <T tone="soft">calories a day</T>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {([['protein', 'Protein'], ['carbs', 'Carbs'], ['fat', 'Fat']] as const).map(([k, name]) => (
          <View key={k} accessible style={{ flex: 1 }}>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: t[k], marginBottom: 6 }} />
            <T v="heading">{g.targets[k]} g</T><T v="small" tone="soft">{name}</T>
          </View>
        ))}
      </View>
      <T>{`You burn about ${formatCount(g.maintenance)} calories a day. ${change ? `This is ${formatCount(Math.abs(change))} ${change < 0 ? 'less' : 'more'}.` : 'This matches it.'}`}</T>
      <T tone="soft">{capped ? 'Protein is 35% of your calories, the most that’s advised.' : `Protein is ${protein} of body weight.`} Fat is 30% of calories, and carbs are the rest.</T>
      <T tone="soft">{`Vitamins and minerals use the recommended amounts for your age and sex, like ${SAMPLES.map((n) => `${NUTRIENTS[n].label.replace('Dietary fiber', 'fiber').toLowerCase()} ${formatAmount(defaultTarget(n, body, g.targets.kcal, now) ?? 0, NUTRIENTS[n].unit)}`).join(', ')}.`}</T>
      <T v="small" tone="soft">Calories come from the National Academies’ 2023 equations, built on measured energy use. They’re averages, so your real number can differ. If you are pregnant, breastfeeding or have a medical condition, set goals with your doctor.</T>
    </View>
  );
}
