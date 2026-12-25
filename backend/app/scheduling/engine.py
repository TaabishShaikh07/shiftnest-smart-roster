"""Deterministic monthly roster generation.

Pure functions over plain data (no database), so the same input always gives
the same roster and every rule is unit-testable.

Rules, in order of precedence for each employee-day:

1. Locked cells (manual edits from the previous version) are kept as they are.
2. Approved leave -> L.  Scheduled comp-off -> CO.
3. FIXED weekly off -> WO (hard rule).
4. A public holiday on which none of the employee's brand processes operate -> H.
5. Remaining weekly offs per Monday-Sunday week (``weekly_offs_per_week``,
   pro-rated for partial weeks at the month edges; H already counts as rest):
   the PREFERRED day is used when it does not push any of the employee's brand
   processes below its minimum staff; otherwise the day where the employee is
   least needed. Ties break on the earliest date, so results are stable.
6. Every other day -> W.

Coverage: on each operating day a brand process is covered by all of its
working PRIMARY employees; if they are fewer than the minimum staff, working
BACKUP employees are added (``is_backup_cover``). Gaps that remain are left
for the validator to report: the engine never pretends a gap is covered.
"""

from __future__ import annotations

import calendar
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta

WORK, WEEKLY_OFF, LEAVE, HOLIDAY, COMP_OFF = "W", "WO", "L", "H", "CO"
STATUSES = frozenset({WORK, WEEKLY_OFF, LEAVE, HOLIDAY, COMP_OFF})


@dataclass(frozen=True)
class Employee:
    id: int
    code: str
    status: str = "ACTIVE"  # ACTIVE | NOTICE | INACTIVE
    weekly_offs_per_week: int = 1


@dataclass(frozen=True)
class BrandProcess:
    id: int
    calendar_type: str  # ALL_DAYS | DAILY_EXCEPT_HOLIDAYS | MON_SAT_EXCEPT_HOLIDAYS
    min_staff: int = 1
    is_active: bool = True
    label: str = ""


@dataclass(frozen=True)
class Assignment:
    employee_id: int
    brand_process_id: int
    role: str  # PRIMARY | BACKUP


@dataclass(frozen=True)
class WeeklyOffRule:
    employee_id: int
    day_of_week: int  # 0 = Sunday ... 6 = Saturday
    rule_type: str  # FIXED | PREFERRED


@dataclass(frozen=True)
class Requirement:
    brand_process_id: int
    min_staff: int
    day_of_week: int | None = None
    specific_date: date | None = None


@dataclass
class RosterInput:
    month: date  # first day of the month
    employees: list[Employee]
    brand_processes: list[BrandProcess]
    assignments: list[Assignment]
    weekly_off_rules: list[WeeklyOffRule] = field(default_factory=list)
    holidays: set[date] = field(default_factory=set)
    leave_days: set[tuple[int, date]] = field(default_factory=set)  # approved leave
    comp_off_days: set[tuple[int, date]] = field(default_factory=set)  # scheduled comp-offs
    requirements: list[Requirement] = field(default_factory=list)
    locked: dict[tuple[int, date], str] = field(default_factory=dict)  # preserved cells


@dataclass
class RosterResult:
    statuses: dict[tuple[int, date], str]
    # (employee_id, date) -> list of (brand_process_id, is_backup_cover)
    coverage: dict[tuple[int, date], list[tuple[int, bool]]]


def pg_dow(day: date) -> int:
    """0 = Sunday ... 6 = Saturday (PostgreSQL's convention, used by the schema)."""
    return (day.weekday() + 1) % 7


def month_days(month: date) -> list[date]:
    count = calendar.monthrange(month.year, month.month)[1]
    return [month.replace(day=d) for d in range(1, count + 1)]


def weeks_of(days: list[date]) -> list[list[date]]:
    """Monday-Sunday weeks, clipped to the month."""
    weeks: dict[date, list[date]] = defaultdict(list)
    for d in days:
        weeks[d - timedelta(days=d.weekday())].append(d)
    return [weeks[k] for k in sorted(weeks)]


def required_offs(weekly_offs: int, days_in_week: int) -> int:
    """Offs owed in a (possibly partial) week, rounded half up."""
    return (weekly_offs * days_in_week * 2 + 7) // 14


def required_staff(data: RosterInput) -> dict[tuple[int, date], int]:
    """Minimum staff per (brand process, day); a day missing from the map is closed.

    Specific-date requirement > weekday requirement > brand_process.min_staff.
    The calendar decides whether a process operates; a specific-date
    requirement overrides the calendar (0 closes, >0 opens).
    """
    by_date = {(r.brand_process_id, r.specific_date): r.min_staff for r in data.requirements if r.specific_date}
    by_dow = {(r.brand_process_id, r.day_of_week): r.min_staff for r in data.requirements if r.day_of_week is not None}
    result: dict[tuple[int, date], int] = {}
    for bp in data.brand_processes:
        if not bp.is_active:
            continue
        for d in month_days(data.month):
            if (bp.id, d) in by_date:
                n = by_date[(bp.id, d)]
            elif operates(bp.calendar_type, d, d in data.holidays):
                n = by_dow.get((bp.id, pg_dow(d)), bp.min_staff)
            else:
                n = 0
            if n > 0:
                result[(bp.id, d)] = n
    return result


def operates(calendar_type: str, day: date, is_holiday: bool) -> bool:
    if calendar_type == "ALL_DAYS":
        return True
    if is_holiday:
        return False
    if calendar_type == "MON_SAT_EXCEPT_HOLIDAYS":
        return pg_dow(day) != 0
    return True  # DAILY_EXCEPT_HOLIDAYS


def assign_day(
    day: date,
    statuses: dict[tuple[int, date], str],
    need: dict[tuple[int, date], int],
    primaries: dict[int, list[int]],
    backups: dict[int, list[int]],
) -> dict[int, list[tuple[int, bool]]]:
    """Which brand processes each working employee covers on ``day``."""
    covered: dict[int, list[tuple[int, bool]]] = defaultdict(list)
    for (bp_id, d), n in sorted(need.items()):
        if d != day:
            continue
        working = [e for e in primaries.get(bp_id, []) if statuses.get((e, day)) == WORK]
        for e in working:
            covered[e].append((bp_id, False))
        if len(working) < n:
            extra = [e for e in backups.get(bp_id, []) if statuses.get((e, day)) == WORK]
            for e in extra[: n - len(working)]:
                covered[e].append((bp_id, True))
    return covered


def generate(data: RosterInput) -> RosterResult:
    days = month_days(data.month)
    need = required_staff(data)
    active = sorted((e for e in data.employees if e.status != "INACTIVE"), key=lambda e: e.code)
    active_ids = {e.id for e in active}

    primaries: dict[int, list[int]] = defaultdict(list)
    backups: dict[int, list[int]] = defaultdict(list)
    emp_bps: dict[int, list[int]] = defaultdict(list)
    code = {e.id: e.code for e in active}
    for a in sorted(data.assignments, key=lambda a: (a.brand_process_id, code.get(a.employee_id, ""))):
        if a.employee_id not in active_ids:
            continue
        (primaries if a.role == "PRIMARY" else backups)[a.brand_process_id].append(a.employee_id)
        if a.role == "PRIMARY":
            emp_bps[a.employee_id].append(a.brand_process_id)

    fixed = {(r.employee_id, r.day_of_week) for r in data.weekly_off_rules if r.rule_type == "FIXED"}
    preferred = defaultdict(set)
    for r in data.weekly_off_rules:
        if r.rule_type == "PREFERRED":
            preferred[r.employee_id].add(r.day_of_week)

    statuses: dict[tuple[int, date], str] = {}
    # 1-4: fixed decisions.
    for e in active:
        for d in days:
            key = (e.id, d)
            if key in data.locked:
                statuses[key] = data.locked[key]
            elif key in data.leave_days:
                statuses[key] = LEAVE
            elif key in data.comp_off_days:
                statuses[key] = COMP_OFF
            elif (e.id, pg_dow(d)) in fixed:
                statuses[key] = WEEKLY_OFF
            elif d in data.holidays and not any((bp, d) in need for bp in emp_bps[e.id]):
                statuses[key] = HOLIDAY

    def available(bp_id: int, d: date, exclude: int | None = None) -> int:
        """Primary + backup staff not yet ruled out for bp on d."""
        people = set(primaries.get(bp_id, [])) | set(backups.get(bp_id, []))
        return sum(1 for p in people if p != exclude and statuses.get((p, d), WORK) == WORK)

    # 5: weekly offs, employee by employee in code order (deterministic).
    for week in weeks_of(days):
        for e in active:
            owed = required_offs(e.weekly_offs_per_week, len(week))
            rest = sum(1 for d in week if statuses.get((e.id, d)) in (WEEKLY_OFF, HOLIDAY))
            while rest < owed:
                open_days = [d for d in week if (e.id, d) not in statuses]
                if not open_days:
                    break

                def shortfall(d: date) -> int:
                    """Staff missing across the employee's processes if they are off on d."""
                    return sum(max(0, need[(bp, d)] - available(bp, d, exclude=e.id))
                               for bp in set(emp_bps[e.id]) if (bp, d) in need)

                def needed(d: date) -> int:
                    return sum(1 for bp in set(emp_bps[e.id]) if (bp, d) in need)

                best = min(shortfall(d) for d in open_days)
                prefs = [d for d in open_days if pg_dow(d) in preferred[e.id] and shortfall(d) == best]
                choice = prefs[0] if prefs else min(
                    open_days, key=lambda d: (shortfall(d), needed(d), d.toordinal()))
                statuses[(e.id, choice)] = WEEKLY_OFF
                rest += 1

    # 6: everything else is a working day.
    for e in active:
        for d in days:
            statuses.setdefault((e.id, d), WORK)

    # 7: repair. For each remaining gap, move a flexible weekly off (not FIXED,
    # not locked) of an eligible primary/backup to another day of the same week
    # where that creates no new gap. Deterministic order: date, process, code.
    _repair_gaps(days, statuses, need, primaries, backups, emp_bps, fixed, data.locked, code)

    coverage: dict[tuple[int, date], list[tuple[int, bool]]] = {}
    for d in days:
        for emp_id, items in assign_day(d, statuses, need, primaries, backups).items():
            coverage[(emp_id, d)] = items
    return RosterResult(statuses=statuses, coverage=coverage)


def _staffed(bp_id: int, d: date, statuses, primaries, backups, exclude: int | None = None) -> int:
    people = set(primaries.get(bp_id, [])) | set(backups.get(bp_id, []))
    return sum(1 for p in people if p != exclude and statuses.get((p, d)) == WORK)


def _repair_gaps(days, statuses, need, primaries, backups, emp_bps, fixed, locked, code) -> None:
    week_of = {d: d - timedelta(days=d.weekday()) for d in days}
    for (bp_id, d), n in sorted(need.items(), key=lambda kv: (kv[0][1], kv[0][0])):
        candidates = primaries.get(bp_id, []) + [b for b in backups.get(bp_id, []) if b not in primaries.get(bp_id, [])]
        for emp in candidates:
            if _staffed(bp_id, d, statuses, primaries, backups) >= n:
                break
            key = (emp, d)
            if statuses.get(key) != WEEKLY_OFF or key in locked or (emp, pg_dow(d)) in fixed:
                continue
            # Another day this week where emp works and is not needed below minimum.
            for alt in sorted((x for x in days if week_of[x] == week_of[d] and x != d), key=lambda x: x.toordinal()):
                alt_key = (emp, alt)
                if statuses.get(alt_key) != WORK or alt_key in locked or (emp, pg_dow(alt)) in fixed:
                    continue
                emp_need = [b for b in set(emp_bps[emp]) | {b for b, ppl in backups.items() if emp in ppl}
                            if (b, alt) in need]
                if all(_staffed(b, alt, statuses, primaries, backups, exclude=emp) >= need[(b, alt)] for b in emp_need):
                    statuses[key], statuses[alt_key] = WORK, WEEKLY_OFF
                    break
