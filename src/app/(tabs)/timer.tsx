import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useOverlays } from '../../components/overlays';
import { RestBar } from '../../components/RestBar';
import { Button, Loading, Screen, T } from '../../components/ui';
import { AddButton, ClosedExercise } from '../../components/workout/parts';
import { TimedExercise } from '../../components/workout/TimedExercise';
import { useExerciseSheets } from '../../components/workout/useExerciseSheets';
import { loadTimer, saveTimer, type SetClock, type Timer } from '../../db/settings';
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
  const { toast } = useOverlays();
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
    const next = { ...(latest.current ?? { set: null, rest: null, last: null }), ...patch };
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
  const { exercises, past } = log.data;
  const timed = exercises.find((x) => x.exercise.id === timer.set?.exerciseId);
  const clock = timed ? timer.set : null;
  const running = clock != null && clock.stoppedAt == null;
  const resume = exercises.find((x) => x.exercise.id === timer.last?.exerciseId) ?? [...exercises].reverse().find((x) => x.sets.length) ?? exercises[0];
  const current = timed ?? exercises.find((x) => x.exercise.id === openId) ?? resume;

  const restFor = (seconds: number, next: string) => {
    if (seconds <= 0) { void cancelRestAlert(); return null; }
    void scheduleRestAlert(seconds, `Next: ${next}`);
    return { endsAt: Date.now() + seconds * 1000, next };
  };
  const start = (x: WorkoutExercise, s: Pick<SetClock, 'warmup' | 'weightKg'>) => {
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
    const ticket = askForExercises((p) => { void log.add(p).then((ids) => { if (ids[0] != null) setOpenId(ids[0]); }); });
    router.push({ pathname: '/pick-exercise', params: { ask: ticket, whole: '1' } });
  };
  const rest = timer.rest;

  return (
    <Screen tab title="Timer"
      footer={running ? <Button label="Done" icon="stop" onPress={stop} style={{ minHeight: 76, borderRadius: 38 }} />
        : rest ? <RestBar rest={rest} onAdd={(s) => update({ rest: restFor(Math.max(0, (rest.endsAt - Date.now()) / 1000) + s, rest.next) })} onSkip={() => { void cancelRestAlert(); update({ rest: null }); }} /> : undefined}>
      <T tone="soft" style={{ paddingHorizontal: 6 }}>{exercises.length ? `Sets you time go into ${day === today ? 'today’s' : 'yesterday’s'} log.` : 'Pick what you’re training. Start a set, lift, then tap how many you got. It all goes into today’s log.'}</T>
      {exercises.map((x) => {
        const id = x.exercise.id;
        if (x !== current) {
          const done = working(x);
          return <ClosedExercise key={id} x={x} onMenu={() => menu(x)} detail={done.length ? `${done.length} ${done.length === 1 ? 'set' : 'sets'}, best ${describeBest(done, x.exercise.kind, unit)}` : noteFor(x, past.get(id)!, unit, suggest)}
            onOpen={() => (clock ? toast(running ? 'Finish the set you are timing first' : 'Enter the reps for your last set first') : setOpenId(id))} />;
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
      <AddButton onPress={add} />
      {sheets}
    </Screen>
  );
}
