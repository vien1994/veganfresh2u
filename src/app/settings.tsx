import { isRunningInExpoGo } from 'expo';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { useOverlays } from '../components/overlays';
import { Button, Choices, Field, Row, Screen, Section, T, TextButton } from '../components/ui';
import { APP_VERSION } from '../config';
import { eraseEverything, exportBackup, importBackup } from '../db/backup';
import { today } from '../domain/dates';
import { HEALTH_KINDS, HEALTH_NAMES } from '../domain/health';
import { describeSchedule } from '../domain/schedule';
import { useData } from '../lib/data';
import { cancelRestAlert } from '../lib/restTimer';

/** Saving and restoring leave copies in the app's cache. */
function deleteCachedBackups() {
  try {
    for (const f of new Directory(Paths.cache).list()) if (f.name.startsWith('tare-backup-') || f.name === 'DocumentPicker') f.delete();
  } catch { /* Android clears the cache by itself */ }
}

export default function Settings() {
  const router = useRouter();
  const { db, settings, update, reload } = useData();
  const { ask, toast } = useOverlays();
  const [key, setKey] = useState(settings.usdaKey);
  const [busy, setBusy] = useState<'export' | 'import' | 'erase' | null>(null);
  const fail = (what: string) => (e: unknown) => toast(e instanceof Error ? e.message : `${what} failed. Try again.`);

  const save = async () => {
    setBusy('export');
    try {
      const file = new File(Paths.cache, `tare-backup-${today()}.json`);
      file.create({ overwrite: true });
      await file.write(await exportBackup(db));
      await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save your backup' });
    } catch (e) { fail('Backup')(e); } finally { setBusy(null); }
  };
  const restore = async () => {
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'application/octet-stream', 'text/plain'], copyToCacheDirectory: true });
      const asset = picked.assets?.[0];
      if (!asset) return;
      const json = await new File(asset.uri).text();
      ask({
        title: 'Replace everything on this phone?', message: `${asset.name} will replace all food, workouts, weights and goals here. This cannot be undone.`,
        actions: [{ label: 'Replace my data', danger: true, run: () => {
          setBusy('import');
          importBackup(db, json).then(reload).then(() => toast('Backup restored')).catch(fail('Restore')).finally(() => setBusy(null));
        } }],
      });
    } catch (e) { fail('Restore')(e); }
  };
  const erase = async () => {
    setBusy('erase');
    try {
      await eraseEverything(db);
      await cancelRestAlert();
      deleteCachedBackups();
      await reload();
      // Home sends a new install to setup.
      if (router.canDismiss()) router.dismissAll(); else router.replace('/');
      toast('Everything was erased');
    } catch (e) { fail('Erasing')(e); setBusy(null); }
  };
  // Erase comes first in this prompt so that a double tap cannot land on the button of the next one.
  const askToErase = () => ask({
    title: 'Erase everything?', message: 'This deletes all your food, workouts, weights, goals and settings from this phone. Tare starts over like a new install.',
    actions: [
      { label: 'Erase everything', danger: true, run: () => ask({ title: 'Are you sure?', message: 'There is no undo. Without a saved backup, your data is gone for good.', actions: [{ label: 'Yes, erase it all', danger: true, run: () => void erase() }] }) },
      { label: 'Save a backup first', icon: 'export-variant', run: () => void save() },
    ],
  });
  const exactAlarms = async () => {
    const N = await import('expo-notifications');
    const now = await N.getExactAlarmPermissionsAsync();
    if (now.granted) toast('Rest alerts already arrive on time');
    else await N.requestExactAlarmPermissionsAsync();
  };

  return (
    <Screen back title="Settings">
      <Section title="Dark mode" style={{ marginTop: 4 }}>
        <Choices label="Dark mode" value={settings.theme} onChange={(theme) => void update({ theme })} options={[{ key: 'system', label: 'Match phone' }, { key: 'light', label: 'Off' }, { key: 'dark', label: 'On' }]} />
      </Section>
      <Section>
        <Row icon="playlist-check" title="Guided setup" detail="A few questions to work out your calories and macros" onPress={() => router.push('/setup')} />
        {settings.body ? <Row icon="human-male-height" title="Body info" detail={settings.fromBody ? 'Your goals are worked out from this' : 'Age, height, weight, activity and goal'} onPress={() => router.push('/body')} /> : null}
        <Row icon="target" title="Food and weight goals" detail="Calories, macros, vitamins, minerals and body weight" onPress={() => router.push('/goals')} />
        <Row icon="calendar-check-outline" title="Workout schedule" detail={settings.schedule ? describeSchedule(settings.schedule) : 'Not set yet'} onPress={() => router.push('/plan')} />
      </Section>
      <Section>
        <Row icon="watch-variant" title="Phone, watch and scale" detail={HEALTH_KINDS.some((k) => settings.devices[k]) ? `On for ${HEALTH_KINDS.filter((k) => settings.devices[k]).map((k) => HEALTH_NAMES[k].toLowerCase()).join(', ')}` : 'Bring in steps, weight and more. All off.'} onPress={() => router.push('/devices')} />
      </Section>
      <Section title="Units">
        <Choices label="Units" value={settings.unit} onChange={(unit) => void update({ unit })} options={[{ key: 'lb', label: 'Pounds, miles' }, { key: 'kg', label: 'Kilograms, km' }]} />
      </Section>
      {Platform.OS === 'android' && !isRunningInExpoGo() ? (
        <Section title="Rest timer">
          <Row icon="alarm" title="Alert exactly on time" detail="Android may delay rest alerts when the screen is off unless you allow this" onPress={() => void exactAlarms().catch(fail('That'))} />
        </Section>
      ) : null}
      <Section title="Your data">
        <T tone="soft" style={{ marginBottom: 12 }}>Everything stays on this phone, apart from Android’s own backup if you use it. Save a copy here before you change phones or uninstall.</T>
        <View style={{ gap: 10 }}>
          <Button kind="secondary" icon="export-variant" label="Save a backup" busy={busy === 'export'} onPress={() => void save()} />
          <Button kind="secondary" icon="import" label="Restore a backup" busy={busy === 'import'} onPress={() => void restore()} />
        </View>
      </Section>
      <Section title="USDA key">
        <T tone="soft" style={{ marginBottom: 12 }}>Brand search shares a public key limited to 30 lookups an hour and 50 a day. A free key of your own raises that to 1,000 an hour.</T>
        <Field label="Your key" value={key} onChangeText={setKey} autoCapitalize="none" autoCorrect={false} onBlur={() => { if (key.trim() !== settings.usdaKey) void update({ usdaKey: key.trim() }).then(() => toast(key.trim() ? 'Key saved' : 'Key removed')); }} />
        <TextButton label="Get a free key" onPress={() => void Linking.openURL('https://fdc.nal.usda.gov/api-key-signup')} />
      </Section>
      <Section title="Where the food data comes from">
        <T v="small" tone="soft">Common foods: USDA National Nutrient Database for Standard Reference, Release 28 (2015). Brands: USDA FoodData Central. Barcodes: Open Food Facts contributors, under the Open Database License, then USDA.</T>
        <TextButton label="Open Food Facts license" onPress={() => void Linking.openURL('https://opendatacommons.org/licenses/odbl/1-0/')} />
        <T v="small" tone="soft">Tare {APP_VERSION}</T>
      </Section>
      <Section title="Start over">
        <T tone="soft" style={{ marginBottom: 12 }}>Erases everything in Tare. Backups you saved elsewhere and data in Health Connect stay.</T>
        <Button kind="danger" label="Erase everything" busy={busy === 'erase'} onPress={askToErase} />
      </Section>
    </Screen>
  );
}
