import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { useOverlays } from '../components/overlays';
import { Button, Icon, Loading, Screen, Section, T, TextButton, type IconName } from '../components/ui';
import { HEALTH_KINDS, HEALTH_NAMES, type HealthKind } from '../domain/health';
import { useData } from '../lib/data';
import { health } from '../lib/healthSource';
import { importWeights, useLatest, useReturns } from '../lib/useDevices';
import { useTheme } from '../theme';

const ABOUT: Record<HealthKind, { icon: IconName; off: string; on: string; empty: string }> = {
  steps: { icon: 'shoe-print', off: 'Counted by your phone or watch', on: 'On Home and under Progress', empty: 'On. No steps yet. Android 14 and newer start counting now.' },
  weight: { icon: 'scale-bathroom', off: 'Weigh-ins from a smart scale', on: 'New weigh-ins show up by themselves. Ones you type always win.', empty: 'On. No weigh-ins shared yet.' },
  workouts: { icon: 'watch-variant', off: 'Runs, rides and gym sessions from a watch', on: 'On that day under Workouts', empty: 'On. No workouts shared yet.' },
  heart: { icon: 'heart-outline', off: 'The lowest and highest each day', on: 'On Home', empty: 'On. Nothing shared yet today.' },
  sleep: { icon: 'weather-night', off: 'How long you slept', on: 'On Home and under Progress', empty: 'On. No sleep shared yet.' },
};

/** Connects phone, watch and scale data. Every kind is off until it is turned on here, and asks Android for only that kind. */
export default function Devices() {
  const returns = useReturns();
  const [status, setStatus] = useState<'ready' | 'install' | 'none' | null>(null);
  useEffect(() => { health.status().then(setStatus, () => setStatus('none')); }, [returns]);
  return (
    <Screen back title="Phone, watch and scale">
      {status == null ? <Loading /> : status === 'none' ? (
        <Section title="Not available here" style={{ marginTop: 4 }}><T tone="soft">This needs Health Connect, which this device doesn’t have.</T></Section>
      ) : status === 'install' ? (
        <Section title="One thing first" style={{ marginTop: 4 }}>
          <T tone="soft" style={{ marginBottom: 12 }}>Android shares health data through a free Google app called Health Connect. Install or update it, then come back.</T>
          <Button label="Get Health Connect" onPress={() => void health.install()} />
        </Section>
      ) : (
        <>
          <T tone="soft" style={{ paddingHorizontal: 6, marginBottom: 4 }}>Everything here is off until you turn it on. Tare only reads, and what it reads stays on this phone.</T>
          <Section>{HEALTH_KINDS.map((k) => <Kind key={k} kind={k} />)}</Section>
          <Section title="Using a watch or scale?">
            <T tone="soft">It sends data to its own app first. In that app’s settings, find Health Connect and turn on sharing. Samsung Health, Garmin Connect, Google Health (Fitbit) and Withings have it.</T>
            <TextButton label="Open Health Connect" onPress={() => void health.openSettings()} />
          </Section>
        </>
      )}
    </Screen>
  );
}

function Kind({ kind }: { kind: HealthKind }) {
  const t = useTheme();
  const { db, settings: { devices }, update } = useData();
  const { ask, toast } = useOverlays();
  const [busy, setBusy] = useState(false);
  const on = !!devices[kind];
  const latest = useLatest(kind, on);
  const about = ABOUT[kind], name = HEALTH_NAMES[kind];
  const blocked = on && latest != null && !latest.allowed;

  const turnOn = async () => {
    setBusy(true);
    try {
      if (!(await health.ask(kind))) {
        ask({ title: `${name} is still off`, message: 'Android didn’t give Tare access. If no question came up, you can allow it in Health Connect.', actions: [{ label: 'Open Health Connect', run: () => void health.openSettings() }] });
        return;
      }
      await update({ devices: { ...devices, [kind]: true } });
      if (kind === 'weight') {
        const n = await importWeights(db);
        toast(n ? `${n} ${n === 1 ? 'weigh-in' : 'weigh-ins'} added` : 'Connected. New weigh-ins will show up by themselves.');
      }
    } catch (e) { toast(e instanceof Error ? e.message : 'Health Connect did not answer. Try again.'); } finally { setBusy(false); }
  };
  const turnOff = () => void update({ devices: { ...devices, [kind]: false } });

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68, paddingVertical: 6 }}>
      <Icon name={about.icon} color={on && !blocked ? t.accentInk : t.soft} />
      <View style={{ flex: 1 }}>
        <T v="strong">{name}</T>
        <T v="small" tone={blocked ? 'bad' : 'soft'}>{!on ? about.off : blocked ? 'Android access is off' : latest && !latest.has ? about.empty : about.on}</T>
        {blocked ? <TextButton label="Allow again" onPress={() => void turnOn()} /> : null}
      </View>
      <Switch accessibilityLabel={name} value={on} disabled={busy} onValueChange={(v) => (v ? void turnOn() : turnOff())} trackColor={{ true: t.accent, false: t.line }} thumbColor="#FFFFFF" />
    </View>
  );
}
