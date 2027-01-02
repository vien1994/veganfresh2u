import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { AboutYou, ActivityOptions, AimOptions, GoalResult, Option, PaceOptions } from '../components/goalForm';
import { MACROS, MacroFields, macrosOk } from '../components/MacroFields';
import { useOverlays } from '../components/overlays';
import { Button, Card, Choices, IconButton, Meter, Screen, T, TextButton } from '../components/ui';
import type { Settings } from '../db/settings';
import type { NutritionTargets } from '../domain/goals';
import { parseNumber, type WeightUnit } from '../domain/units';
import { useData } from '../lib/data';
import { useBodyForm } from '../lib/useBodyForm';

type Step = 'goal' | 'about' | 'activity' | 'pace' | 'result' | 'numbers';
const TITLE: Record<Step, string> = {
  goal: 'What’s your goal?', about: 'About you', activity: 'How active are you?', pace: 'How fast?', result: 'Your daily goals', numbers: 'Set your own goals',
};
const KEYS = ['kcal', ...MACROS] as const;

/**
 * Questions for a new install, and for anyone without body info later. The goal comes first, so only people who want
 * numbers worked out are asked about their body. Nothing is saved until the end, and skipping sets no goals.
 */
export default function Setup() {
  const router = useRouter();
  const { settings, update } = useData();
  const { toast } = useOverlays();
  const f = useBodyForm();
  const [first] = useState(!settings.setupDone);
  const [trail, setTrail] = useState<Step[]>(['goal']);
  const [checked, setChecked] = useState(false);
  const [text, setText] = useState<Partial<Record<(typeof KEYS)[number], string>>>({});
  const step = trail[trail.length - 1]!;
  const go = (s: Step) => { setChecked(false); setTrail((l) => [...l, s]); };
  const back = () => { setChecked(false); setTrail((l) => (l.length > 1 ? l.slice(0, -1) : l)); };

  const deep = trail.length > 1;
  useEffect(() => {
    if (!deep) return;
    const on = BackHandler.addEventListener('hardwareBackPress', () => { back(); return true; });
    return () => on.remove();
  }, [deep]);

  const leave = async (patch: Partial<Settings>) => {
    await update({ ...patch, setupDone: true });
    if (first) router.replace('/'); else router.back();
  };
  const accept = async () => {
    if (!f.body || !f.goals) return;
    await f.saveWeight();
    await leave({ unit: f.unit, body: f.body, targets: { ...settings.targets, ...f.goals.targets }, fromBody: true });
    toast('Goals set. Change them any time in Settings.');
  };
  const typeOwn = (from: NutritionTargets) => { setText(Object.fromEntries(KEYS.map((k) => [k, from[k] != null ? String(from[k]) : '']))); go('numbers'); };
  const saveOwn = async () => {
    setChecked(true);
    if (!macrosOk(text)) return;
    const targets = { ...settings.targets };
    for (const k of KEYS) { const n = parseNumber(text[k] ?? ''); if (n) targets[k] = n; else delete targets[k]; }
    // Coming from worked-out goals, the body info still fits their vitamins.
    if (f.body) await f.saveWeight();
    await leave({ targets, fromBody: false, ...(f.body ? { body: f.body, unit: f.unit } : {}) });
    toast('Goals set. Change them any time in Settings.');
  };
  const someNumber = KEYS.some((k) => parseNumber(text[k] ?? ''));

  const adjusting = step === 'numbers' && trail.includes('result');
  const path: Step[] = step === 'numbers' && !adjusting ? ['goal', 'numbers'] : f.aim === 'maintain' ? ['goal', 'about', 'activity', 'result'] : ['goal', 'about', 'activity', 'pace', 'result'];
  const at = step === 'numbers' ? path.length : path.indexOf(step) + 1;

  const footer = step === 'about' ? <Button label="Next" onPress={() => { setChecked(true); if (f.about) go('activity'); }} />
    : step === 'result' ? (
      <View style={{ gap: 4 }}>
        <Button label="Use these goals" onPress={() => void accept()} />
        <TextButton label="Change the numbers" onPress={() => typeOwn(f.goals!.targets)} style={{ alignSelf: 'center', paddingHorizontal: 20 }} />
      </View>
    ) : step === 'numbers' ? <Button label="Save goals" disabled={!someNumber} onPress={() => void saveOwn()} /> : undefined;

  return (
    <Screen topOn={step} footer={footer} headerBelow={(
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingLeft: 6, paddingRight: 22, gap: 8 }}>
        {deep || !first ? <IconButton icon={deep ? 'arrow-left' : 'close'} label={deep ? 'Back' : 'Close'} onPress={() => (deep ? back() : router.back())} /> : <View style={{ width: 10 }} />}
        <View accessible accessibilityRole="progressbar" accessibilityLabel={`Step ${at} of ${path.length}`} style={{ flex: 1 }}><Meter fraction={at / path.length} /></View>
      </View>
    )}>
      <View style={{ paddingHorizontal: 6, paddingBottom: 16, gap: 6 }}>
        {step === 'goal' && first ? <T v="strong" tone="accentInk">Welcome to Tare</T> : null}
        <T v="title" accessibilityRole="header">{TITLE[step]}</T>
        {step === 'goal' ? <T tone="soft">Tare can work out daily calories and macros for you. You can change everything later in Settings.</T>
          : step === 'about' ? <T tone="soft">This works out how much you burn. It stays on this phone.</T>
          : step === 'activity' ? <T tone="soft">Count your job and your training. If you’re between two, pick the lower one.</T>
          : step === 'pace' && !(f.thin && f.aim === 'lose') ? <T tone="soft">{f.aim === 'lose' ? 'Slower is easier to keep up and protects more muscle.' : 'Muscle builds slowly, so extra calories past a point turn into fat.'}</T>
          : step === 'numbers' ? <T tone="soft">{adjusting ? 'Change any of the numbers worked out for you.' : 'Type the goals you already have.'}</T> : null}
      </View>

      {step === 'goal' ? (
        <AimOptions value={f.aim} onPick={(a) => { f.pickAim(a); go('about'); }}>
          <Option icon="pencil-outline" title="Set my own numbers" detail="You already know your calories and macros" onPress={() => typeOwn(settings.targets)} />
          {first ? <Option icon="skip-next-outline" title="Skip for now" detail="Just log food, with no goals" onPress={() => void leave({})} /> : null}
        </AimOptions>
      ) : step === 'about' ? (
        <Card style={{ marginTop: 0, gap: 14 }}>
          <View>
            <T v="smallStrong">Units</T>
            <Choices label="Units" value={f.unit} onChange={(u: WeightUnit) => f.changeUnit(u)} options={[{ key: 'lb', label: 'Pounds, feet' }, { key: 'kg', label: 'Kilograms, cm' }]} />
          </View>
          <AboutYou form={f} checked={checked} />
        </Card>
      ) : step === 'activity' ? <ActivityOptions value={f.activity} onPick={(a) => { f.setActivity(a); go(f.aim === 'maintain' ? 'result' : 'pace'); }} />
        : step === 'pace' ? <PaceOptions form={f} onPick={(kg) => { f.setRate(kg); go('result'); }} onOther={() => setTrail(['goal'])} />
        : step === 'result' ? <Card style={{ marginTop: 0 }}><GoalResult form={f} /></Card>
        : <Card style={{ marginTop: 0 }}><MacroFields text={text} onChange={(k, v) => setText((o) => ({ ...o, [k]: v }))} checked={checked} /></Card>}
    </Screen>
  );
}
