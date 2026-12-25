"""Independent roster validation.

Checks any roster (engine output or manually edited) against the rules,
re-deriving requirements from the raw input instead of trusting the engine.

HARD issues (a mandatory rule is broken):
  UNCOVERED_DAY       an operating brand process has nobody on a day it needs staff
  UNDERSTAFFED        fewer staff than the minimum
  LEAVE_CONFLICT      someone is working on an approved leave day
  FIXED_OFF_WORKED    someone is working on a FIXED weekly off day
  INVALID_ASSIGNMENT  coverage by someone not assigned to that brand process,
                      not working that day, or inactive
SOFT issues (a preference or good practice is not met):
  INSUFFICIENT_REST   fewer weekly offs in a week than contracted
  PREFERRED_OFF_WORKED working on a PREFERRED off day
  BACKUP_COVER        a brand process relies on backup cover that day

Gaps carry ``suggested_backups``: assigned staff who could be moved onto that
day (not on leave, comp-off or FIXED off, not already covering it).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date

from app.scheduling.engine import (
    COMP_OFF,
    HOLIDAY,
    LEAVE,
    WEEKLY_OFF,
    WORK,
    RosterInput,
    month_days,
    pg_dow,
    required_offs,
    required_staff,
    weeks_of,
)


@dataclass
class Issue:
    severity: str  # HARD | SOFT
    code: str
    day: date
    message: str
    brand_process_id: int | None = None
    employee_id: int | None = None
    details: dict = field(default_factory=dict)


def staffed_by_day(
    data: RosterInput,
    statuses: dict[tuple[int, date], str],
    coverage: dict[tuple[int, date], list[tuple[int, bool]]],
) -> tuple[dict[tuple[int, date], list[tuple[int, bool]]], list[Issue]]:
    """Who validly staffs each (brand process, day), plus INVALID_ASSIGNMENT issues.

    A saved cover counts only if the person is active, working that day and
    assigned to the brand process. Shared by ``validate`` and
    ``app.scheduling.coverage.summarize`` so both apply exactly the same rule.
    """
    issues: list[Issue] = []
    employees = {e.id: e for e in data.employees}
    label = {bp.id: bp.label or f"brand process {bp.id}" for bp in data.brand_processes}
    roles = {(a.employee_id, a.brand_process_id): a.role for a in data.assignments}
    name = lambda emp_id: employees[emp_id].code if emp_id in employees else f"employee {emp_id}"  # noqa: E731

    staffed: dict[tuple[int, date], list[tuple[int, bool]]] = {}
    for (emp_id, d), items in sorted(coverage.items()):
        for bp_id, is_backup in items:
            emp = employees.get(emp_id)
            problem = None
            if emp is None or emp.status == "INACTIVE":
                problem = "is inactive"
            elif statuses.get((emp_id, d)) != WORK:
                problem = f"is not working (status {statuses.get((emp_id, d))})"
            elif (emp_id, bp_id) not in roles:
                problem = "is not assigned to it"
            if problem:
                issues.append(Issue("HARD", "INVALID_ASSIGNMENT", d,
                                    f"{name(emp_id)} covers {label.get(bp_id, bp_id)} on {d} but {problem}.",
                                    bp_id, emp_id))
                continue
            staffed.setdefault((bp_id, d), []).append((emp_id, is_backup))
    return staffed, issues


def validate(
    data: RosterInput,
    statuses: dict[tuple[int, date], str],
    coverage: dict[tuple[int, date], list[tuple[int, bool]]],
) -> list[Issue]:
    issues: list[Issue] = []
    days = month_days(data.month)
    need = required_staff(data)
    employees = {e.id: e for e in data.employees}
    label = {bp.id: bp.label or f"brand process {bp.id}" for bp in data.brand_processes}
    roles = {(a.employee_id, a.brand_process_id): a.role for a in data.assignments}
    fixed = {(r.employee_id, r.day_of_week) for r in data.weekly_off_rules if r.rule_type == "FIXED"}
    preferred = {(r.employee_id, r.day_of_week) for r in data.weekly_off_rules if r.rule_type == "PREFERRED"}
    name = lambda emp_id: employees[emp_id].code if emp_id in employees else f"employee {emp_id}"  # noqa: E731

    # Coverage per (bp, day), checking each assignment is valid.
    staffed, invalid = staffed_by_day(data, statuses, coverage)
    issues.extend(invalid)

    for (bp_id, d), n in sorted(need.items(), key=lambda kv: (kv[0][1], kv[0][0])):
        people = staffed.get((bp_id, d), [])
        if len(people) < n:
            busy = {p for p, _ in people}
            suggestions = sorted(
                (emp_id for (emp_id, b), _role in roles.items()
                 if b == bp_id and emp_id not in busy and emp_id in employees
                 and employees[emp_id].status != "INACTIVE"
                 and statuses.get((emp_id, d)) not in (LEAVE, COMP_OFF)
                 and (emp_id, pg_dow(d)) not in fixed),
                key=lambda e: (roles[(e, bp_id)] != "BACKUP", name(e)),
            )
            code = "UNCOVERED_DAY" if not people else "UNDERSTAFFED"
            issues.append(Issue(
                "HARD", code, d,
                f"{label[bp_id]} has {len(people)} of {n} required staff on {d}.",
                bp_id, None,
                {"required": n, "staffed": len(people), "suggested_backups": [name(e) for e in suggestions[:5]],
                 "suggested_backup_ids": suggestions[:5]},
            ))
        elif any(is_backup for _, is_backup in people):
            issues.append(Issue("SOFT", "BACKUP_COVER", d, f"{label[bp_id]} relies on backup cover on {d}.",
                                bp_id, next(p for p, b in people if b)))

    for emp_id, emp in sorted(employees.items(), key=lambda kv: kv[1].code):
        if emp.status == "INACTIVE":
            continue
        for d in days:
            status = statuses.get((emp_id, d))
            if status == WORK and (emp_id, d) in data.leave_days:
                issues.append(Issue("HARD", "LEAVE_CONFLICT", d, f"{emp.code} is rostered to work on approved leave ({d}).",
                                    None, emp_id))
            if status == WORK and (emp_id, pg_dow(d)) in fixed:
                issues.append(Issue("HARD", "FIXED_OFF_WORKED", d, f"{emp.code} is rostered on a fixed weekly off ({d}).",
                                    None, emp_id))
            if status == WORK and (emp_id, pg_dow(d)) in preferred:
                issues.append(Issue("SOFT", "PREFERRED_OFF_WORKED", d, f"{emp.code} works on a preferred off day ({d}).",
                                    None, emp_id))
        for week in weeks_of(days):
            owed = required_offs(emp.weekly_offs_per_week, len(week))
            rest = sum(1 for d in week if statuses.get((emp_id, d)) in (WEEKLY_OFF, HOLIDAY))
            if rest < owed:
                issues.append(Issue("SOFT", "INSUFFICIENT_REST", week[0],
                                    f"{emp.code} has {rest} of {owed} weekly offs in the week of {week[0]}.",
                                    None, emp_id, {"owed": owed, "given": rest}))
    return issues
