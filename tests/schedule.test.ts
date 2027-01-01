import { describe, expect, it } from 'vitest';
import { describeSchedule, nextDay, perWeek, weekday } from '../src/domain/schedule';

// 2027-01-01 is a Friday.
describe('workout schedule', () => {
  const mwf = { days: [4, 0, 2] };
  it('counts from Monday', () => expect([weekday('2027-01-01'), weekday('2027-01-03'), weekday('2027-01-04')]).toEqual([4, 6, 0]));
  it('finds the next day to train', () => {
    expect(nextDay(mwf, '2027-01-01', [])).toBe('2027-01-01');
    expect(nextDay(mwf, '2027-01-01', ['2027-01-01'])).toBe('2027-01-04');
    expect(nextDay(mwf, '2027-01-02', [])).toBe('2027-01-04');
    expect(nextDay({ days: [4] }, '2027-01-01', ['2027-01-01'])).toBe('2027-01-08');
    expect(nextDay({ perWeek: 3 }, '2027-01-01', [])).toBeNull();
  });
  it('says it in words', () => {
    expect([describeSchedule(mwf), describeSchedule({ perWeek: 1 }), describeSchedule({ perWeek: 4 }), describeSchedule({ days: [0, 1, 2, 3, 4, 5, 6] })]).toEqual(['Mon, Wed, Fri', 'Once a week', '4 times a week', 'Every day']);
    expect(perWeek(mwf)).toBe(3);
  });
});
