import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { AboutYou, ActivityOptions, AimOptions, GoalResult, PaceOptions } from '../components/goalForm';
import { useOverlays } from '../components/overlays';
import { Button, Screen, Section, T, TextButton } from '../components/ui';
import { useData } from '../lib/data';
import { useBodyForm } from '../lib/useBodyForm';

/** Body info on one page, to change after setup. Goals only move when this is saved. */
export default function BodyInfo() {
  const router = useRouter();
  const { settings, update } = useData();
  const { toast } = useOverlays();
  const f = useBodyForm();
  // Numbers somebody typed are theirs, so replacing them has to be their choice.
  const typedOwn = (['kcal', 'protein', 'carbs', 'fat'] as const).some((k) => settings.targets[k] != null) && !settings.fromBody;
  const save = async (useGoals: boolean) => {
    if (!f.body || !f.goals) return;
    await f.saveWeight();
    await update({ body: f.body, ...(useGoals ? { targets: { ...settings.targets, ...f.goals.targets }, fromBody: true } : {}) });
    toast(useGoals ? 'Goals updated' : 'Body info saved');
    router.back();
  };
  return (
    <Screen back title="Body info" footer={(
      <View style={{ gap: 4 }}>
        <Button label={typedOwn ? 'Save and use these goals' : 'Save'} disabled={!f.goals} onPress={() => void save(true)} />
        {typedOwn && f.goals ? <TextButton label="Save, but keep my calories and macros" onPress={() => void save(false)} style={{ alignSelf: 'center' }} /> : null}
      </View>
    )}>
      <Section style={{ marginTop: 4 }}><AboutYou form={f} checked /></Section>
      <Section title="How active are you?"><ActivityOptions value={f.activity} onPick={f.setActivity} /></Section>
      <Section title="What’s your goal?"><AimOptions value={f.aim} onPick={f.pickAim} /></Section>
      {f.aim && f.aim !== 'maintain' && f.about && f.activity ? <Section title="How fast?"><PaceOptions form={f} onPick={f.setRate} /></Section> : null}
      <Section title="Your daily goals">{f.goals ? <GoalResult form={f} /> : <T tone="soft">Fill in everything above to see your goals.</T>}</Section>
    </Screen>
  );
}
