import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { SetClock } from '../../db/settings';
import type { WorkoutExercise, WorkoutSet } from '../../db/workouts';
import type { SetValues } from '../../domain/training';
import { formatDuration, formatWeight, parseNumber, toKg, type WeightUnit } from '../../domain/units';
import { noteFor, repsLastTime, startWeight, suggestedReps, working, type Past } from '../../lib/workoutPlan';
import { useTheme } from '../../theme';
import { BigStepper } from '../BigStepper';
import { PlateDiagram } from '../plates';
import { SetEntry, useSetDraft } from '../SetEntry';
import { Button, T, TextButton } from '../ui';
import { ExerciseCard, WarmupToggle } from './parts';

type Props = {
  x: WorkoutExercise; past: Past; unit: WeightUnit; suggest: boolean; clock: SetClock | null; onStart: (s: Pick<SetClock, 'warmup' | 'weightKg'>) => void; onDiscard: () => void;
  onLog: (v: SetValues, warmup: boolean) => void; onProblem: (text: string) => void; onMenu: () => void; onEdit: (s: WorkoutSet) => void;
};

/** The number pad for reps. Anything past it can be typed. */
const PER_ROW = 5, MOST_REPS = 50;

const lifts = (x: WorkoutExercise) => x.exercise.kind === 'weight' || x.exercise.kind === 'bodyweight';

/** Start, lift, done, then say what you got. Nothing about the result is assumed beforehand. */
export function TimedExercise(p: Props) {
  const { x, past, unit, suggest, clock } = p;
  return (
    <ExerciseCard x={x} unit={unit} before={past.records} note={noteFor(x, past, unit, suggest)} good={suggest && past.plan.action === 'add-weight'} onMenu={p.onMenu} onEdit={p.onEdit}>
      {!clock ? <Ready {...p} /> : clock.stoppedAt == null ? <Running {...p} clock={clock} /> : <Result {...p} clock={clock} stoppedAt={clock.stoppedAt} />}
    </ExerciseCard>
  );
}

const weightLabel = (x: WorkoutExercise, unit: WeightUnit) => (x.exercise.kind === 'weight' ? `Weight, ${unit}` : `Added weight, ${unit}`);

function Ready({ x, past, unit, suggest, onStart }: Props) {
  const [weight, setWeight] = useState(() => { const kg = startWeight(x, past, suggest); return kg ? formatWeight(kg, unit) : ''; });
  const [warmup, setWarmup] = useState(false);
  const n = parseNumber(weight);
  const weightKg = n ? toKg(n, unit) : null;
  return (
    <>
      {lifts(x) ? <View style={{ flexDirection: 'row' }}><BigStepper decimal label={weightLabel(x, unit)} value={weight} onChange={setWeight} step={unit === 'lb' ? 5 : 2.5} placeholder={x.exercise.kind === 'weight' ? '–' : '0'} /></View> : null}
      {x.exercise.equipment === 'Barbell' && weightKg ? <PlateDiagram weightKg={weightKg} unit={unit} /> : null}
      <Button icon="play" label={warmup ? 'Start warm-up' : x.exercise.kind === 'cardio' ? 'Start' : `Start set ${working(x).length + 1}`} onPress={() => onStart({ warmup, weightKg })} />
      {x.exercise.kind === 'weight' ? <WarmupToggle on={warmup} onChange={setWarmup} /> : null}
    </>
  );
}

/** Counts from the clock rather than by ticks, so it stays right after the app was in the background. */
function Running({ x, unit, clock, onDiscard }: Props & { clock: SetClock }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(i); }, []);
  const what = clock.warmup ? 'Warm-up' : x.exercise.kind === 'cardio' ? '' : `Set ${working(x).length + 1}`;
  return (
    <View style={{ alignItems: 'center', paddingTop: 8 }}>
      <T accessibilityRole="timer" v="hero" tabular maxFontSizeMultiplier={1.1} style={{ fontSize: 84, lineHeight: 96, letterSpacing: -3 }}>{formatDuration(Math.floor((now - clock.startedAt) / 1000))}</T>
      <T tone="soft">{[what, clock.weightKg ? `${formatWeight(clock.weightKg, unit)} ${unit}` : ''].filter(Boolean).join(', ')}</T>
      <TextButton label="Cancel" tone="bad" onPress={onDiscard} style={{ paddingHorizontal: 20 }} />
    </View>
  );
}

function Result({ x, past, unit, suggest, clock, stoppedAt, onLog, onProblem, onDiscard }: Props & { clock: SetClock; stoppedAt: number }) {
  const t = useTheme();
  const { kind } = x.exercise;
  const seconds = Math.max(1, Math.round((stoppedAt - clock.startedAt) / 1000));
  const entry = useSetDraft({ weightKg: clock.weightKg, reps: null, seconds, meters: null }, kind, unit);
  const [typing, setTyping] = useState(false);
  const before = repsLastTime(x, past);
  const aim = suggestedReps(x, past, suggest);
  const save = (v: SetValues) => {
    if (kind === 'weight' && v.weightKg == null) onProblem('Enter the weight first');
    else onLog(lifts(x) ? { ...v, seconds } : v, clock.warmup);
  };
  if (!lifts(x)) {
    return (
      <>
        <SetEntry entry={entry} kind={kind} unit={unit} />
        <Button label="Save" onPress={() => (entry.problem ? onProblem(entry.problem) : save(entry.values))} />
        <TextButton label="Throw this one away" tone="bad" onPress={onDiscard} style={{ alignSelf: 'center', paddingHorizontal: 20, marginVertical: -8 }} />
      </>
    );
  }
  return (
    <>
      <View style={{ paddingHorizontal: 4 }}>
        <T v="title">How many reps?</T>
        <T v="small" tone="soft">{`That took ${formatDuration(seconds)}.${before ? ` Last time you got ${before}.` : ''}${aim ? ` You were going for ${aim}.` : ''}`}</T>
      </View>
      {typing ? (
        <>
          <SetEntry entry={entry} kind={kind} unit={unit} />
          <Button label="Save" onPress={() => (entry.problem ? onProblem(entry.problem) : save(entry.values))} />
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4, marginVertical: -12 }}>
            <TextButton label="Type it or fix the weight" onPress={() => setTyping(true)} />
            <TextButton label="Throw away" tone="bad" onPress={onDiscard} />
          </View>
          {/* Runs down the page from 1, so the screen shows as many as fit and the rest are a scroll away. */}
          <View style={{ gap: 8 }}>
            {Array.from({ length: MOST_REPS / PER_ROW }, (_, row) => (
              <View key={row} style={{ flexDirection: 'row', gap: 8 }}>
                {Array.from({ length: PER_ROW }, (_, i) => {
                  const n = row * PER_ROW + i + 1;
                  const same = n === before;
                  return (
                    <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n} ${n === 1 ? 'rep' : 'reps'}${same ? ', same as last time' : ''}`} onPress={() => save({ ...entry.values, reps: n })}
                      style={({ pressed }) => ({ flex: 1, minHeight: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? t.accent : same ? t.accentWell : t.well })}>
                      {({ pressed }) => <T v="title" tabular maxFontSizeMultiplier={1.15} style={{ fontSize: 23, color: pressed ? t.onAccent : same ? t.accentInk : t.ink }}>{n}</T>}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </>
      )}
    </>
  );
}
