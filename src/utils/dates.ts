/**
 * Small, time-zone-safe helpers for the `YYYY-MM-DD` date strings the API
 * uses. Calendar dates are handled as plain numbers (never through the local
 * time zone) so a date never shifts by a day.
 */
import type { Holiday, LeaveRequest } from '../types/roster';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export interface DateParts {
  year: number;
  month: number; // 1-12
  day: number;
}

export function parseIsoDate(value: string): DateParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) throw new Error(`Invalid date: ${value}`);
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

const pad = (n: number) => String(n).padStart(2, '0');

export function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** `YYYY-MM` for a `YYYY-MM-DD` date. */
export function monthOf(value: string): string {
  return value.slice(0, 7);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** `2026-12` + 24 -> `2026-12-24`. */
export function dateInMonth(monthKey: string, day: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  return toIsoDate(year, month, day);
}

/** Today's calendar date in the browser's time zone. */
export function todayIso(now: Date = new Date()): string {
  return toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/**
 * Splits an inclusive date range into one `{month, days}` entry per calendar
 * month, e.g. 2026-12-30..2027-01-02 -> [{2026-12,[30,31]}, {2027-01,[1,2]}].
 */
export function splitRangeByMonth(start: string, end: string): { month: string; days: number[] }[] {
  const from = parseIsoDate(start);
  const to = parseIsoDate(end);
  const result: { month: string; days: number[] }[] = [];
  let year = from.year;
  let month = from.month;
  // Guard against reversed or absurd ranges (the API never sends them).
  for (let guard = 0; guard < 240; guard++) {
    const isFirst = year === from.year && month === from.month;
    const isLast = year === to.year && month === to.month;
    const firstDay = isFirst ? from.day : 1;
    const lastDay = isLast ? to.day : daysInMonth(year, month);
    const days: number[] = [];
    for (let d = firstDay; d <= lastDay; d++) days.push(d);
    if (days.length) result.push({ month: `${year}-${pad(month)}`, days });
    if (isLast || year > to.year || (year === to.year && month > to.month)) break;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return result;
}

/** `24 Dec 2026`. */
export function formatDate(value: string): string {
  const { year, month, day } = parseIsoDate(value);
  return `${day} ${MONTH_SHORT[month - 1]} ${year}`;
}

/** `24–26 Dec 2026`, `30 Dec 2026 – 2 Jan 2027`, or `14 Jan 2027`. */
export function formatDateRange(start: string, end: string): string {
  if (start === end) return formatDate(start);
  const a = parseIsoDate(start);
  const b = parseIsoDate(end);
  if (a.year === b.year && a.month === b.month) {
    return `${a.day}–${b.day} ${MONTH_SHORT[a.month - 1]} ${a.year}`;
  }
  return `${formatDate(start)} – ${formatDate(end)}`;
}

/** Display range for a leave; falls back to month + day numbers. */
export function formatLeaveDates(leave: Pick<LeaveRequest, 'startDate' | 'endDate' | 'month' | 'days'>): string {
  if (leave.startDate && leave.endDate) return formatDateRange(leave.startDate, leave.endDate);
  if (!leave.days.length) return '—';
  const sorted = [...leave.days].sort((x, y) => x - y);
  return formatDateRange(dateInMonth(leave.month, sorted[0]), dateInMonth(leave.month, sorted[sorted.length - 1]));
}

/** `25 December 2026` for a holiday. */
export function formatHolidayDate(holiday: Pick<Holiday, 'date' | 'month' | 'day'>): string {
  const iso = holiday.date ?? dateInMonth(holiday.month, holiday.day);
  const { year, month, day } = parseIsoDate(iso);
  return `${day} ${MONTH_LONG[month - 1]} ${year}`;
}
