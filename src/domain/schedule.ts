import { addDays, daysBetween, weekStart, type Day } from './dates';

/** When someone means to train: on set days (0 is Monday), or a number of times on any days. */
export type Schedule = { days: number[] } | { perWeek: number };

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const weekday = (day: Day) => daysBetween(weekStart(day), day);

export const perWeek = (s: Schedule) => ('days' in s ? s.days.length : s.perWeek);

/** The next day to train, today included unless it is done. Null without set days. */
export function nextDay(s: Schedule, today: Day, trained: Day[]): Day | null {
  if (!('days' in s)) return null;
  for (let i = trained.includes(today) ? 1 : 0; i <= 7; i++) {
    const day = addDays(today, i);
    if (s.days.includes(weekday(day))) return day;
  }
  return null;
}

export function describeSchedule(s: Schedule): string {
  if (!('days' in s)) return s.perWeek === 1 ? 'Once a week' : `${s.perWeek} times a week`;
  return s.days.length === 7 ? 'Every day' : [...s.days].sort((a, b) => a - b).map((d) => DAY_NAMES[d]!.slice(0, 3)).join(', ');
}
