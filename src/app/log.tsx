import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { NutritionLabel } from '../components/nutrition';
import { useOverlays } from '../components/overlays';
import { Button, Choices, Field, Icon, IconButton, Loading, Screen, T, TextButton } from '../components/ui';
import { deleteEntry, deleteFood, getEntry, getFood, logFood, restoreEntry, updateEntry, type LogEntry } from '../db/foods';
import { defaultChoice, MEAL_LABEL, MEALS, nutrientsFor, portionsFor, type Food, type Meal } from '../domain/food';
import { relativeDay } from '../domain/dates';
import { caloriesLookWrong, scaleNutrients } from '../domain/nutrients';
import { parseNumber } from '../domain/units';
import { useData } from '../lib/data';
import { getDraft, setDraft } from '../lib/handoff';
import { dataChanged } from '../lib/live';
import { font, useTheme } from '../theme';

/** Adds a food (from the handoff) or edits a logged entry (from `?entry=`). */
export default function LogFood() {
  const { db } = useData();
  const params = useLocalSearchParams<{ entry?: string }>();
  const [loaded, setLoaded] = useState<{ entry: LogEntry; food: Food | null } | null | undefined>(undefined);
  useEffect(() => {
    if (!params.entry) return;
    void getEntry(db, Number(params.entry)).then(async (entry) => setLoaded(entry && { entry, food: entry.foodId ? await getFood(db, entry.foodId) : null }));
  }, [db, params.entry]);

  if (params.entry) {
    if (loaded === undefined) return <Screen back title=""><Loading /></Screen>;
    if (!loaded) return <Redirect href="/food" />;
    return <Editor key={loaded.entry.id} food={loaded.food} entry={loaded.entry} day={loaded.entry.day} meal={loaded.entry.meal} />;
  }
  const draft = getDraft();
  if (!draft) return <Redirect href="/food" />;
  return <Editor food={draft.food} entry={null} day={draft.day} meal={draft.meal} />;
}

function Editor({ food, entry, day, meal: initialMeal }: { food: Food | null; entry: LogEntry | null; day: string; meal: Meal }) {
  const t = useTheme();
  const router = useRouter();
  const { db, goals } = useData();
  const { ask, toast } = useOverlays();
  const [meal, setMeal] = useState(initialMeal);

  const portions = useMemo(() => {
    const all = food ? portionsFor(food) : [];
    // The food may have been edited or deleted since. The portion as logged always stays on offer.
    if (entry && !all.some((p) => p.label === entry.portion)) all.unshift({ label: entry.portion, amount: entry.amount / entry.quantity });
    return all;
  }, [food, entry]);
  const first = entry ? { portion: portions.find((p) => p.label === entry.portion)!, quantity: entry.quantity } : defaultChoice(food!);
  const [portion, setPortion] = useState(first.portion);
  const [text, setText] = useState(String(+first.quantity.toFixed(2)));
  const quantity = parseNumber(text);
  const valid = quantity != null && quantity > 0;
  const amount = (quantity ?? 0) * portion.amount;
  // An entry keeps the nutrients it was logged with.
  const nutrients = entry ? scaleNutrients(entry.nutrients, amount / entry.amount) : nutrientsFor(food!, amount);

  const fine = portion.amount === 1 || portion.label === 'oz' || portion.label === 'fl oz';
  const step = portion.label === 'g' || portion.label === 'ml' ? 10 : fine ? 1 : 0.5;
  const nudge = (dir: 1 | -1) => setText(String(+Math.max(step, (quantity ?? 0) + dir * step).toFixed(2)));
  const choosePortion = (label: string) => {
    const next = portions.find((p) => p.label === label)!;
    setPortion(next);
    // Keep roughly the same amount of food when switching to weight; otherwise start at one.
    setText(next.label === 'g' || next.label === 'ml' ? String(Math.round(amount) || 100) : next.label === 'oz' || next.label === 'fl oz' ? String(+(amount / next.amount).toFixed(1) || 1) : '1');
  };

  const save = async () => {
    if (!valid) return;
    const choice = { portion: portion.label, quantity, amount };
    if (entry) await updateEntry(db, entry, { ...choice, meal });
    else await logFood(db, food!, { day, meal }, choice);
    dataChanged();
    if (!entry) toast(`Added to ${MEAL_LABEL[meal].toLowerCase()}`);
    router.back();
  };
  const remove = async () => {
    await deleteEntry(db, entry!.id);
    dataChanged();
    router.back();
    toast(`Removed ${entry!.name}`, () => { void restoreEntry(db, entry!).then(dataChanged); });
  };
  const deleteMine = () => ask({
    title: `Delete ${food!.name}?`, message: 'It leaves your foods for good. Meals you already logged it in stay as they are.',
    actions: [{ label: 'Delete food', danger: true, run: () => void deleteFood(db, food!.id!).then(() => { dataChanged(); router.back(); toast(`${food!.name} deleted`); }) }],
  });
  const correct = () => {
    setDraft({ food: food!, day, meal });
    router.replace({ pathname: '/new-food', params: { fix: '1', day, meal } });
  };

  const name = entry?.name ?? food!.name;
  const brand = entry?.brand ?? food?.brand;
  return (
    <Screen back title={entry ? 'Edit food' : 'Add food'}
      right={entry ? <IconButton icon="trash-can-outline" label="Remove from log" onPress={() => void remove()} /> : undefined}
      footer={<Button label={entry ? 'Save' : `Add to ${MEAL_LABEL[meal].toLowerCase()}${relativeDay(day) === 'Today' ? '' : `, ${relativeDay(day)}`}`} disabled={!valid} onPress={() => void save()} />}>
      <T v="title" style={{ fontSize: 25, lineHeight: 30, paddingHorizontal: 4 }}>{name}</T>
      {brand ? <T tone="soft" style={{ paddingHorizontal: 4 }}>{brand}</T> : null}
      {!entry && food?.detail ? <T v="small" tone="soft" style={{ paddingHorizontal: 4 }}>{food.detail}</T> : null}

      {food?.source === 'off' && caloriesLookWrong(food.nutrients) ? (
        <View style={{ flexDirection: 'row', gap: 10, backgroundColor: t.card, borderRadius: 22, padding: 16, marginTop: 14 }}>
          <Icon name="alert-outline" color={t.bad} />
          <T v="small" style={{ flex: 1 }}>The calories listed do not match the protein, carbs and fat. Check them against the package before you add this.</T>
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 20 }}>
        <IconButton icon="minus" label="Less" onPress={() => nudge(-1)} round />
        <Field style={{ flex: 1 }} value={text} onChangeText={setText} keyboardType="decimal-pad" selectTextOnFocus accessibilityLabel="Quantity"
          inputStyle={{ textAlign: 'center', fontSize: 24, fontFamily: font.heavy }} />
        <IconButton icon="plus" label="More" onPress={() => nudge(1)} round />
      </View>
      <View style={{ marginTop: 8 }}>
        <Choices wrap label="Portion" value={portion.label} onChange={choosePortion} options={portions.map((p) => ({ key: p.label, label: p.label }))} />
      </View>
      <View style={{ marginTop: 2, marginBottom: 2 }}>
        <Choices label="Meal" value={meal} onChange={setMeal} options={MEALS.map((m) => ({ key: m, label: MEAL_LABEL[m] }))} />
      </View>
      <NutritionLabel nutrients={nutrients} targets={goals} hideUnknown />
      {!entry && food && food.source !== 'usda' ? <TextButton label="Something wrong? Correct this food" onPress={correct} style={{ marginTop: 12 }} /> : null}
      {!entry && food?.source === 'custom' && food.id != null ? <TextButton label="Delete this food" tone="bad" onPress={deleteMine} /> : null}
    </Screen>
  );
}
