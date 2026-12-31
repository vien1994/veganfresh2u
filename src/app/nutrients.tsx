import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { NutritionLabel } from '../components/nutrition';
import { Choices, Loading, Screen, T, TextButton } from '../components/ui';
import { entriesBetween } from '../db/foods';
import { addDays, longDate, today } from '../domain/dates';
import { scaleNutrients, sumNutrients } from '../domain/nutrients';
import { useData } from '../lib/data';
import { useLive } from '../lib/live';

export default function Nutrients() {
  const router = useRouter();
  const { db, settings } = useData();
  const params = useLocalSearchParams<{ day?: string; span?: 'day' | 'week' }>();
  const day = params.day ?? today();
  const [span, setSpan] = useState<'day' | 'week'>(params.span ?? 'day');
  const entries = useLive(() => entriesBetween(db, span === 'day' ? day : addDays(day, -6), day), [db, day, span]);
  const days = new Set(entries?.map((e) => e.day)).size;
  const sum = sumNutrients((entries ?? []).map((e) => e.nutrients));
  return (
    <Screen back title="Nutrients">
      <Choices label="Period" value={span} onChange={setSpan} options={[{ key: 'day', label: longDate(day) }, { key: 'week', label: 'Average, last 7 days' }]} />
      {!entries ? <Loading /> : !entries.length ? <T tone="soft" style={{ paddingVertical: 24 }}>Nothing logged {span === 'day' ? 'on this day' : 'this week'} yet.</T> : (
        <>
          {span === 'week' ? <T v="small" tone="soft" style={{ marginBottom: 10 }}>Averaged over the {days} {days === 1 ? 'day' : 'days'} with food logged.</T> : null}
          <NutritionLabel nutrients={span === 'week' ? scaleNutrients(sum.totals, 1 / days) : sum.totals} targets={settings.targets} reported={sum.reported} count={sum.count} />
          <T v="small" tone="soft" style={{ marginTop: 12 }}>“From 2 of 4 foods” means the other two did not list that nutrient, so you may have had more. Packaged foods often list only a few vitamins and minerals.</T>
        </>
      )}
      <TextButton label="Change daily goals" onPress={() => router.push('/goals')} />
    </Screen>
  );
}
