import { importDatabaseFromAssetAsync, openDatabaseAsync } from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { migrate } from '../db/schema';
import { loadSettings, saveSettings, type Settings } from '../db/settings';
import type { Db } from '../db/types';
import { today } from '../domain/dates';
import { resolveGoals, type NutritionTargets } from '../domain/goals';
import { dataChanged } from './live';

// Rename this when the bundled file changes, so updates install the new copy.
const USDA_FILE = 'usda-sr28-v1.db';

async function open(): Promise<{ db: Db; usda: Db }> {
  const db: Db = await openDatabaseAsync('tare.db');
  await migrate(db);
  await importDatabaseFromAssetAsync(USDA_FILE, { assetId: require('../../assets/db/foods.db') });
  const usda: Db = await openDatabaseAsync(USDA_FILE);
  return { db, usda };
}

type Data = { db: Db; usda: Db; settings: Settings; /** Daily goals in force for every nutrient. */ goals: NutritionTargets; update: (patch: Partial<Settings>) => Promise<void>; reload: () => Promise<void> };
const DataContext = createContext<Data | null>(null);

export function useData(): Data {
  const d = useContext(DataContext);
  if (!d) throw new Error('useData needs DataProvider');
  return d;
}

export function DataProvider({ children, fallback }: { children: ReactNode; fallback: (error: Error | null) => ReactNode }) {
  const [dbs, setDbs] = useState<{ db: Db; usda: Db } | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    open()
      .then(async (o) => { setSettings(await loadSettings(o.db)); setDbs(o); })
      .catch((e: unknown) => setError(e instanceof Error ? e : new Error(String(e))));
  }, []);

  const reload = useCallback(async () => {
    if (!dbs) return;
    setSettings(await loadSettings(dbs.db));
    dataChanged();
  }, [dbs]);
  const update = useCallback(async (patch: Partial<Settings>) => {
    if (!dbs) return;
    await saveSettings(dbs.db, patch);
    await reload();
  }, [dbs, reload]);

  const value = useMemo(() => (dbs && settings ? { ...dbs, settings, goals: resolveGoals(settings.targets, settings.body, today()), update, reload } : null), [dbs, settings, update, reload]);
  if (!value) return fallback(error);
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
