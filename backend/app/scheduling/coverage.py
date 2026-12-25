"""Per-day staffing summary of a saved roster (read-only; no scheduling).

For each active brand process it reports, per day of the month, how many
staff are required and how many valid primaries and backups cover it. It is
built from the same inputs the validator uses (``required_staff`` and
``staffed_by_day`` on the saved ``roster_assignments``), so a day is short
here exactly when the validator raises UNCOVERED_DAY / UNDERSTAFFED for it.

Requirements are the *current* coverage rules: for a published roster the
summary reflects today's rules, not the rules at publish time.
"""

from __future__ import annotations

from datetime import date
from typing import Any

from app.scheduling.engine import RosterInput, month_days, required_staff
from app.scheduling.validator import staffed_by_day


def summarize(
    data: RosterInput,
    statuses: dict[tuple[int, date], str],
    coverage: dict[tuple[int, date], list[tuple[int, bool]]],
) -> list[dict[str, Any]]:
    """One entry per active brand process, ordered by id.

    ``required``, ``primary`` and ``backup`` are lists indexed by day - 1.
    ``required`` is 0 on days the process is closed.
    """
    need = required_staff(data)
    staffed, _invalid = staffed_by_day(data, statuses, coverage)
    days = month_days(data.month)
    result: list[dict[str, Any]] = []
    for bp in sorted((bp for bp in data.brand_processes if bp.is_active), key=lambda bp: bp.id):
        people = [staffed.get((bp.id, d), []) for d in days]
        result.append({
            "brand_process_id": bp.id,
            "required": [need.get((bp.id, d), 0) for d in days],
            "primary": [sum(1 for _, is_backup in p if not is_backup) for p in people],
            "backup": [sum(1 for _, is_backup in p if is_backup) for p in people],
        })
    return result
