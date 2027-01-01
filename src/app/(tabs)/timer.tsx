import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, View } from 'react-native';
import { useOverlays } from '../../components/overlays';
import { RestBar } from '../../components/RestBar';
import { Button, Loading, Screen, T } from '../../components/ui';
import { AddButton, ClosedExercise } from '../../components/workout/parts';
import { TimedExercise } from '../../components/workout/TimedExercise';
import { useExerciseSheets } from '../../components/workout/useExerciseSheets';
import { IDLE, loadTimer, saveTimer, type SetClock, type Timer } from '../../db/settings';
import type { WorkoutExercise } from '../../db/workouts';
import { useData } from '../../lib/data';
import { useDayLog } from '../../lib/dayLog';
import { askForExercises } from '../../lib/handoff';
import { cancelRestAlert, scheduleRestAlert } from '../../lib/restTimer';
import { describeBest } from '../../lib/training';
import { useToday } from '../../lib/useToday';
import { noteFor, working } from '../../lib/workoutPlan';

const AWAKE = 'timer';
/** Training that passes midnight belongs to the day it started, until this long after the last set. */
const SAME_VISIT = 3 * 3_600_000;

/** Times sets and rests. What you time goes into today's log, next to anything typed in there. */
export default function TimerTab() {
  const router = useRouter();
  const { db, settings: { unit, suggest } } = useData();
  const { ask, toast } = useOverlays();
  const today = useToday();
  const [timer, setTimer] = useState<Timer | null>(null);
  const last = timer?.last;
  const day = last && (timer.set || Date.now() - last.at < SAME_VISIT) ? last.day : today;
  const log = useDayLog(day);
  const { menu, edit, sheets } = useExerciseSheets(log, true);
  const [openId, setOpenId] = useState<number | null>(null);
  const latest = useRef<Timer | null>(null);
  const focused = useIsFocused();

  useEffect(() => { void loadTimer(db).then((t) => { latest.current = t; setTimer(t); }); }, [db]);
  const update = (patch: Partial<Timer>) => {
    const next = { ...(latest.current ?? IDLE), ...patch };
    latest.current = next;
    setTimer(next);
    void saveTimer(db, next);
  };
  // A rest that ended while you were elsewhere is over. A set being timed is still running.
  useEffect(() => { if (focused && latest.current?.rest && latest.current.rest.endsAt < Date.now()) update({ rest: null }); }, [focused]); // eslint-disable-line react-hooks/exhaustive-deps

  const gone = timer?.set != null && log.data != null && !log.data.exercises.some((x) => x.exercise.id === timer.set!.exerciseId);
  useEffect(() => { if (gone) { void cancelRestAlert(); update({ set: null, rest: null }); } }, [gone]); // eslint-disable-line react-hooks/exhaustive-deps

  const awake = focused && (timer?.set != null || timer?.rest != null);
  useEffect(() => {
    if (!awake) return;
    const on = activateKeepAwakeAsync(AWAKE).catch(() => undefined);
    return () => { void on.then(() => deactivateKeepAwake(AWAKE)).catch(() => undefined); };
  }, [awake]);

  if (!timer || !log.data) return <Screen tab title="Timer"><Loading /></Screen>;
  const { past } = log.data;
  const hidden = timer.hidden?.day === day ? timer.hidden.ids : [];
  const exercises = log.data.exercises.filter((x) => !hidden.includes(x.exercise.id));
  const timed = exercises.find((x) => x.exercise.id === timer.set?.exerciseId);
  const clock = timed ? timer.set : null;
  const running = clock != null && clock.stoppedAt == null;
  const resume = exercises.find((x) => x.exercise.id === timer.last?.exerciseId) ?? [...exercises].reverse().find((x) => x.sets.length) ?? exercises[0];
  const current = timed ?? exercises.find((x) => x.exercise.id === openId) ?? resume;
  // The one you are on comes first, and is alone during a set, so the clock is always in view.
  const shown = current ? [current, ...(clock ? [] : exercises.filter((x) => x !== current))] : [];

  const restFor = (seconds: number, next: string) => {
    if (seconds <= 0) { void cancelRestAlert(); return null; }
    void scheduleRestAlert(seconds, `Next: ${next}`);
    return { endsAt: Date.now() + seconds * 1000, next };
  };
  const start = (x: WorkoutExercise, s: Pick<SetClock, 'warmup' | 'weightKg'>) => {
    // The weight field is about to go away, and Android can leave the keyboard up without it.
    Keyboard.dismiss();
    void cancelRestAlert();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setOpenId(x.exercise.id);
    update({ rest: null, last: { day, at: Date.now(), exerciseId: x.exercise.id }, set: { exerciseId: x.exercise.id, startedAt: Date.now(), stoppedAt: null, ...s } });
  };
  const stop = () => {
    if (!clock || !timed) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    // Rest counts from the last rep, not from when the reps get entered.
    update({ last: { day, at: Date.now(), exerciseId: clock.exerciseId }, set: { ...clock, stoppedAt: Date.now() }, rest: restFor(timed.restSeconds, timed.exercise.name) });
  };
  const add = () => {
    const ticket = askForExercises((p) => { void log.add(p).then((ids) => {
      if (ids[0] != null) setOpenId(ids[0]);
      const put = latest.current?.hidden;
      if (put) update({ hidden: { ...put, ids: put.ids.filter((id) => !ids.includes(id)) } });
    }); });
    router.push({ pathname: '/pick-exercise', params: { ask: ticket, whole: '1' } });
  };
  const finish = () => {
    const done = exercises.filter((x) => x.sets.length);
    const count = done.reduce((n, x) => n + x.sets.length, 0);
    const before = latest.current ?? IDLE;
    Keyboard.dismiss();
    void cancelRestAlert();
    update({ ...IDLE, hidden: { day, ids: [...hidden, ...done.map((x) => x.exercise.id)] } });
    setOpenId(null);
    const dropped = log.dropEmpty();
    // The button is big and close to Skip, so a slip must cost nothing.
    toast(count ? `Workout finished, ${count} ${count === 1 ? 'set' : 'sets'} logged` : 'Timer cleared', () => {
      void dropped.then((putBack) => putBack()).then(() => {
        const left = before.rest ? (before.rest.endsAt - Date.now()) / 1000 : 0;
        update({ ...before, rest: before.rest && left > 0 ? restFor(left, before.rest.next) : null });
        router.navigate('/timer');
      });
    });
    if (!count) return;
    router.navigate({ pathname: '/workouts', params: { day, at: Date.now() } });
  };
  const askFinish = () => {
    if (!clock) finish();
    else ask({ title: 'Finish without this set?', message: running ? 'It is still running. Tap Set done and enter your reps to keep it.' : 'You have not entered its reps yet.', actions: [{ label: 'Finish without it', danger: true, run: finish }] });
  };
  const rest = timer.rest;

  return (
    <Screen tab title="Timer" topOn={`${current?.exercise.id}:${clock != null}`}
      footer={exercises.length ? (
        <View style={{ gap: 10 }}>
          {running ? <Button label="Set done" icon="stop" onPress={stop} style={{ minHeight: 76, borderRadius: 38 }} />
        : rest ? <RestBar rest={rest} onAdd={(s) => update({ rest: restFor(Math.max(0, (rest.endsAt - Date.now()) / 1000) + s, rest.next) })} onSkip={() => { void cancelRestAlert(); update({ rest: null }); }} /> : null}
          <Button kind="finish" icon="check" label="Finish workout" onPress={askFinish} />
        </View>
      ) : undefined}>
      <T tone="soft" style={{ paddingHorizontal: 6 }}>{exercises.length ? `Sets you time go into ${day === today ? 'today’s' : 'yesterday’s'} log.` : 'Pick what you’re training. Start a set, lift, then tap how many you got. It all goes into today’s log.'}</T>
      {shown.map((x) => {
        const id = x.exercise.id;
        if (x !== current) {
          const done = working(x);
          return <ClosedExercise key={id} x={x} onMenu={() => menu(x)} detail={done.length ? `${done.length} ${done.length === 1 ? 'set' : 'sets'}, best ${describeBest(done, x.exercise.kind, unit)}` : noteFor(x, past.get(id)!, unit, suggest)}
            onOpen={() => setOpenId(id)} />;
        }
        // A new key after every set, so the card starts from fresh numbers.
        return (
          <TimedExercise key={`${id}:${x.sets.length}:${unit}:${suggest}`} x={x} past={past.get(id)!} unit={unit} suggest={suggest} clock={clock} onProblem={toast} onMenu={() => menu(x)} onEdit={(s) => edit(x, s)}
            onStart={(s) => start(x, s)} onDiscard={() => { void cancelRestAlert(); update({ set: null, rest: null }); }}
            onLog={(v, warmup) => {
              const c = latest.current?.set;
              // Gone already means a double tap, which must not log two sets.
              if (!c?.stoppedAt) return;
              update({ set: null });
              void log.log(x, v, warmup, { startedAt: c.startedAt, endedAt: c.stoppedAt });
            }} />
        );
      })}
      {clock ? null : <AddButton onPress={add} />}
      {sheets}
    </Screen>
  );
}
