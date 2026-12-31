/** Local calendar day as YYYY-MM-DD. Meals belong to the day the user lived, not the UTC day. */
export type Day = string;

const pad = (n: number) => String(n).padStart(2, '0');

export const toDay = (d: Date): Day => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => toDay(new Date());

export function fromDay(day: Day): Date {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  // Noon, so that adding days never lands on the wrong side of a clock change.
  return new Date(y, m - 1, d, 12);
}

export function addDays(day: Day, n: number): Day {
  const d = fromDay(day);
  d.setDate(d.getDate() + n);
  return toDay(d);
}

export const daysBetween = (a: Day, b: Day) => Math.round((fromDay(b).getTime() - fromDay(a).getTime()) / 86_400_000);

export function dayRange(from: Day, to: Day): Day[] {
  const out: Day[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Monday of that week. */
export function weekStart(day: Day): Day {
  return addDays(day, -((fromDay(day).getDay() + 6) % 7));
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const shortDate = (day: Day) => { const d = fromDay(day); return `${MONTHS[d.getMonth()]} ${d.getDate()}`; };
export const longDate = (day: Day) => `${WEEKDAYS[fromDay(day).getDay()]}, ${shortDate(day)}`;
export const weekdayLetter = (day: Day) => WEEKDAYS[fromDay(day).getDay()]![0]!;

/** For use mid-sentence: "yesterday", but "Friday" and "Dec 4" keep their capitals. */
export function relativeDayInline(day: Day, now: Day = today()): string {
  const text = relativeDay(day, now);
  return Math.abs(daysBetween(day, now)) <= 1 ? text.toLowerCase() : text;
}

export function relativeDay(day: Day, now: Day = today()): string {
  const diff = daysBetween(day, now);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff === -1) return 'Tomorrow';
  if (diff > 1 && diff < 7) return WEEKDAYS[fromDay(day).getDay()]!;
  return shortDate(day);
}
