import { useState } from 'react';
import { latestBodyWeight, setBodyWeight } from '../db/settings';
import { today } from '../domain/dates';
import { ageNow, aimOf, MIN_AGE, suggestFor, underweight, type Activity, type Aim, type Body, type Sex } from '../domain/goals';
import { formatWeight, parseNumber, toKg, type WeightUnit } from '../domain/units';
import { useData } from './data';
import { useLive } from './live';

const feetAndInches = (cm: number): [string, string] => {
  const all = Math.round((cm / 2.54) * 2) / 2;
  return [String(Math.floor(all / 12)), String(all % 12)];
};

/** Body info being filled in, and the goals it works out to. Used by setup and by the Body info page, so both agree. */
export function useBodyForm() {
  const { db, settings } = useData();
  const { body: saved } = settings;
  const now = today();
  const [unit, setUnit] = useState<WeightUnit>(settings.unit);
  const [sex, setSex] = useState<Sex | null>(saved?.sex ?? null);
  const [age, setAge] = useState(saved ? String(ageNow(saved, now)) : '');
  const heightText = (cm: number, u: WeightUnit): [string, string] => (u === 'lb' ? feetAndInches(cm) : [String(Math.round(cm)), '']);
  const [[height, inches], setHeights] = useState<[string, string]>(() => (saved ? heightText(saved.heightCm, unit) : ['', '']));
  /** Null while it still shows the latest weigh-in. */
  const [weight, setWeight] = useState<string | null>(null);
  const [activity, setActivity] = useState<Activity | null>(saved?.activity ?? null);
  const [aim, setAim] = useState<Aim | null>(saved ? aimOf(saved.kgPerWeek) : null);
  const [rate, setRate] = useState<number | null>(saved?.kgPerWeek ?? null);
  const latest = useLive(() => latestBodyWeight(db), [db]);

  const weightText = weight ?? (latest ? formatWeight(latest.kg, unit, 1) : '');
  const years = parseNumber(age), h = parseNumber(height), w = parseNumber(weightText);
  const cm = h == null ? null : unit === 'lb' ? (h * 12 + (parseNumber(inches) ?? 0)) * 2.54 : h;
  // An untouched weight keeps the exact weigh-in, not its rounded text.
  const kg = weight == null && latest ? latest.kg : w == null ? null : toKg(w, unit);
  const problems = {
    sex: sex ? null : 'Pick one. The formulas differ.',
    age: years == null || years > 100 ? 'Enter your age.' : years < MIN_AGE ? `These formulas start at age ${MIN_AGE}. Under that, ask a doctor or dietitian, or go back and set your own numbers.` : null,
    height: cm == null || cm < 120 || cm > 230 ? 'Check your height.' : null,
    weight: kg == null || kg < 35 || kg > 300 ? 'Check your weight.' : null,
  };
  const about = !problems.age && !problems.height && !problems.weight && sex && years != null && cm != null && kg != null ? { sex, age: years, heightCm: cm, weightKg: kg } : null;
  const perWeek = aim === 'maintain' ? 0 : rate;
  const body: Body | null = !about || !activity || aim == null || perWeek == null || aimOf(perWeek) !== aim ? null : {
    sex: about.sex, heightCm: about.heightCm, activity, kgPerWeek: perWeek,
    // An age left as it was keeps its own start day, or its birthday would move every time this is saved.
    ...(saved && ageNow(saved, now) === about.age ? { age: saved.age, ageOn: saved.ageOn } : { age: about.age, ageOn: now }),
  };
  const thin = about != null && underweight(about.heightCm, about.weightKg);
  const worked = body && about ? suggestFor(body, about.weightKg, now) : null;
  const allowed = worked != null && !worked.tooLow && !(thin && aim === 'lose');

  return {
    unit, sex, setSex, age, setAge, height, inches, setHeight: (v: string) => setHeights([v, inches]), setInches: (v: string) => setHeights([height, v]),
    weightText, setWeight, activity, setActivity, aim, rate, setRate, problems, about, thin,
    /** A new aim needs a new speed. */
    pickAim(next: Aim) { if (next !== aim) setRate(null); setAim(next); },
    /** Keeps what was typed, in the new unit. */
    changeUnit(next: WeightUnit) {
      if (next === unit) return;
      if (cm != null) setHeights(heightText(cm, next));
      if (weight != null && kg != null) setWeight(formatWeight(kg, next, 1));
      setUnit(next);
    },
    body: allowed ? body : null, goals: allowed ? worked : null,
    /** Weight lives in the weigh-ins, so a changed one is today's. */
    async saveWeight() { if (weight != null && kg != null && (!latest || Math.abs(latest.kg - kg) > 0.01)) await setBodyWeight(db, now, kg); },
  };
}
export type BodyForm = ReturnType<typeof useBodyForm>;
