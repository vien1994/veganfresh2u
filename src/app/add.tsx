import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDeferredValue, useEffect, useState } from 'react';
import { View } from 'react-native';
import { searchBranded } from '../api/usda';
import { useOverlays } from '../components/overlays';
import { Button, Choices, Field, Icon, IconButton, Loading, Row, Screen, Section, T, TextButton } from '../components/ui';
import { USDA_DEMO_KEY } from '../config';
import { deleteEntry, logFood, myFoods, searchUsda } from '../db/foods';
import { defaultChoice, describeAmount, MEAL_LABEL, MEALS, nutrientsFor, type Food, type Meal } from '../domain/food';
import { formatCount } from '../domain/units';
import { useData } from '../lib/data';
import { setDraft } from '../lib/handoff';
import { dataChanged, useLive } from '../lib/live';
import { explainLookupError } from '../lib/lookup';
import { today } from '../domain/dates';

type Online = { query: string; state: 'loading' | 'done' | 'error'; foods: Food[]; message?: string };

export default function AddFood() {
  const router = useRouter();
  const { db, usda, settings } = useData();
  const { toast } = useOverlays();
  const params = useLocalSearchParams<{ day?: string; meal?: Meal }>();
  const day = params.day ?? today();
  const [meal, setMeal] = useState<Meal>(params.meal ?? 'snacks');
  const [query, setQuery] = useState('');
  const q = useDeferredValue(query.trim());
  const [online, setOnline] = useState<Online | null>(null);
  useEffect(() => { setOnline((o) => (o && o.query !== q ? null : o)); }, [q]);

  const mine = useLive(() => myFoods(db, q, q ? 8 : 30), [db, q]);
  const common = useLive(() => (q.length >= 2 ? searchUsda(usda, q) : Promise.resolve([])), [usda, q]);
  const known = new Set(mine?.filter((f) => f.source === 'usda').map((f) => f.sourceId));
  const others = common?.filter((f) => !known.has(f.sourceId)) ?? [];

  const open = (food: Food) => { setDraft({ food, day, meal }); router.push('/log'); };
  const quickAdd = async (food: Food) => {
    const { portion, quantity } = defaultChoice(food);
    const id = await logFood(db, food, { day, meal }, { portion: portion.label, quantity, amount: quantity * portion.amount });
    dataChanged();
    toast(`Added ${food.name}, ${describeAmount(quantity, portion.label)}`, () => { void deleteEntry(db, id).then(dataChanged); });
  };
  const searchOnline = async () => {
    setOnline({ query: q, state: 'loading', foods: [] });
    let next: Online;
    try { next = { query: q, state: 'done', foods: await searchBranded(q, settings.usdaKey || USDA_DEMO_KEY) }; }
    catch (e) { next = { query: q, state: 'error', foods: [], message: explainLookupError(e) }; }
    setOnline((o) => (o?.query === next.query ? next : o));
  };

  const item = (f: Food) => {
    const { portion, quantity } = defaultChoice(f);
    const kcal = nutrientsFor(f, quantity * portion.amount).kcal ?? 0;
    const amount = describeAmount(quantity, portion.label);
    return (
      <Row key={`${f.source}${f.sourceId ?? f.id}`} title={f.name} detail={`${formatCount(kcal)} cal, ${amount}${f.brand ? `, ${f.brand}` : ''}`} onPress={() => open(f)}
        right={<IconButton round="accent" icon="plus" label={`Add ${f.name}, ${amount}`} onPress={() => void quickAdd(f)} style={{ width: 44, height: 44, marginRight: -6 }} />} />
    );
  };

  return (
    <Screen back title="Add food" headerBelow={(
      <View style={{ paddingHorizontal: 16, gap: 4 }}>
        <Field autoFocus value={query} onChangeText={setQuery} placeholder="Search foods" returnKeyType="search" autoCorrect={false}
          onSubmitEditing={() => { if (q.length >= 2 && !online) void searchOnline(); }}
          left={<View style={{ paddingLeft: 12 }}><Icon name="magnify" /></View>}
          right={query ? <IconButton icon="close" label="Clear search" onPress={() => setQuery('')} />
            : <IconButton icon="barcode-scan" label="Scan a barcode" onPress={() => router.push({ pathname: '/scan', params: { day, meal } })} />} />
        <Choices label="Meal" value={meal} onChange={setMeal} options={MEALS.map((m) => ({ key: m, label: MEAL_LABEL[m] }))} />
      </View>
    )}>
      {mine?.length ? <Section style={{ marginTop: 6 }} title={q ? 'Your foods' : 'Recent'}>{mine.map(item)}</Section> : null}
      {!q && mine && !mine.length ? (
        <View style={{ paddingTop: 24, paddingHorizontal: 6, gap: 8 }}>
          <T v="heading">Search or scan to log your first food</T>
          <T tone="soft">Foods you log show up here, ready to add again with one tap.</T>
        </View>
      ) : null}
      {others.length ? <Section style={{ marginTop: mine?.length ? 12 : 6 }} title="Common foods">{others.map(item)}</Section> : null}
      {q.length >= 2 && common && mine && !others.length && !mine.length ? <T tone="soft" style={{ paddingVertical: 20 }}>No common food matches “{q}”. Try the brands below.</T> : null}
      {q.length >= 2 ? (
        <Section title="Brands">
          {!online ? <Button kind="secondary" icon="cloud-search-outline" label={`Search brands for “${q}”`} onPress={() => void searchOnline()} />
            : online.state === 'loading' ? <Loading />
            : online.state === 'error' ? <View style={{ gap: 10 }}><T tone="bad">{online.message}</T><Button kind="secondary" label="Try again" onPress={() => void searchOnline()} /></View>
            : online.foods.length ? online.foods.map(item)
            : <T tone="soft">No brand matches. Check the spelling, scan the barcode, or create the food below.</T>}
        </Section>
      ) : null}
      <TextButton label="Create a food from its label" onPress={() => router.push({ pathname: '/new-food', params: { day, meal, name: q } })} style={{ marginTop: 16 }} />
    </Screen>
  );
}
