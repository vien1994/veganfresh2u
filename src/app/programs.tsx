import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useOverlays } from '../components/overlays';
import { Button, Card, Screen, T } from '../components/ui';
import { PROGRAMS } from '../db/exercises';
import { listRoutines } from '../db/workouts';
import { useData } from '../lib/data';
import { useLive } from '../lib/live';
import { useTraining } from '../lib/training';

export default function Programs() {
  const router = useRouter();
  const { db } = useData();
  const { install } = useTraining();
  const { toast } = useOverlays();
  const saved = useLive(() => listRoutines(db), [db]);
  return (
    <Screen back title="Programs">
      <T tone="soft" style={{ paddingHorizontal: 6 }}>Ready-made plans, if you want one. Adding one puts its workouts next to your saved ones, where you can change or delete them.</T>
      {PROGRAMS.map((p) => {
        const added = p.routines.every((r) => saved?.some((x) => x.name === r.name));
        return (
          <Card key={p.name}>
            <T v="heading">{p.name}</T>
            <T tone="soft">{p.summary}</T>
            <View style={{ gap: 8, marginVertical: 14 }}>
              {p.routines.map((r) => <View key={r.name}><T v="smallStrong">{r.name}</T><T v="small" tone="soft">{r.slots.map(([n]) => n).join(', ')}</T></View>)}
            </View>
            <Button kind="secondary" label={added ? 'Added' : 'Add these workouts'} disabled={added || !saved} onPress={() => { void install(p).then(() => { toast(`${p.name} added to Train`); router.back(); }); }} />
          </Card>
        );
      })}
    </Screen>
  );
}
