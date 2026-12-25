import { describe, expect, it } from 'vitest';
import {
  daysInMonth,
  formatDateRange,
  formatHolidayDate,
  formatLeaveDates,
  splitRangeByMonth,
  todayIso,
} from './dates';

describe('dates', () => {
  it('splits ranges by month, including leap years and year ends', () => {
    expect(splitRangeByMonth('2026-12-30', '2027-01-02')).toEqual([
      { month: '2026-12', days: [30, 31] },
      { month: '2027-01', days: [1, 2] },
    ]);
    expect(splitRangeByMonth('2028-02-28', '2028-03-01')).toEqual([
      { month: '2028-02', days: [28, 29] },
      { month: '2028-03', days: [1] },
    ]);
    expect(splitRangeByMonth('2027-01-14', '2027-01-14')).toEqual([{ month: '2027-01', days: [14] }]);
    expect(daysInMonth(2027, 2)).toBe(28);
  });

  it('formats like the existing screens', () => {
    expect(formatDateRange('2026-12-24', '2026-12-26')).toBe('24–26 Dec 2026');
    expect(formatDateRange('2026-12-30', '2027-01-02')).toBe('30 Dec 2026 – 2 Jan 2027');
    expect(formatLeaveDates({ startDate: '2027-01-14', endDate: '2027-01-14', month: '2027-01', days: [14] })).toBe(
      '14 Jan 2027',
    );
    expect(formatLeaveDates({ month: '2026-12', days: [26, 24, 25] })).toBe('24–26 Dec 2026');
    expect(formatHolidayDate({ date: '2027-05-01', month: '2027-05', day: 1 })).toBe('1 May 2027');
  });

  it('reads today from the local calendar, not UTC', () => {
    expect(todayIso(new Date(2026, 11, 25, 23, 59))).toBe('2026-12-25');
  });
});
