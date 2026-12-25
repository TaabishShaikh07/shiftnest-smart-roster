"""Unit tests for the saved-roster coverage summary (no database)."""

import random
from datetime import date

from app.scheduling.coverage import summarize
from app.scheduling.engine import (
    Assignment,
    BrandProcess,
    Employee,
    Requirement,
    RosterInput,
    generate,
    month_days,
)
from app.scheduling.validator import staffed_by_day, validate

JAN = date(2027, 1, 1)  # Friday; 31 days
HOLIDAY = date(2027, 1, 26)  # Tuesday


def base(**over) -> RosterInput:
    """bp 1: single owner A (365 days) with backup C. bp 2: Mon-Sat except holidays, primary C.
    bp 3: inactive. Z is an inactive primary on bp 1."""
    data = RosterInput(
        month=JAN,
        employees=[Employee(1, "A"), Employee(3, "C"), Employee(9, "Z", status="INACTIVE")],
        brand_processes=[BrandProcess(1, "ALL_DAYS", 1, label="Solo/CS"),
                         BrandProcess(2, "MON_SAT_EXCEPT_HOLIDAYS", 1, label="Other/OM"),
                         BrandProcess(3, "ALL_DAYS", 1, is_active=False, label="Old/RET")],
        assignments=[Assignment(1, 1, "PRIMARY"), Assignment(3, 1, "BACKUP"), Assignment(3, 2, "PRIMARY"),
                     Assignment(9, 1, "PRIMARY")],
        holidays={HOLIDAY},
    )
    for key, value in over.items():
        setattr(data, key, value)
    return data


def by_bp(summary):
    return {entry["brand_process_id"]: entry for entry in summary}


def test_one_entry_per_active_brand_process_with_daily_arrays():
    data = base()
    result = generate(data)
    summary = by_bp(summarize(data, result.statuses, result.coverage))
    assert sorted(summary) == [1, 2]  # bp 3 is inactive
    for entry in summary.values():
        assert len(entry["required"]) == len(entry["primary"]) == len(entry["backup"]) == 31


def test_backup_cover_is_counted_when_the_owner_is_on_leave():
    leave_day = date(2027, 1, 12)
    data = base(leave_days={(1, leave_day)})
    result = generate(data)
    bp1 = by_bp(summarize(data, result.statuses, result.coverage))[1]
    i = leave_day.day - 1
    assert result.statuses[(1, leave_day)] == "L"
    assert (bp1["required"][i], bp1["primary"][i], bp1["backup"][i]) == (1, 0, 1)
    assert not [x for x in validate(data, result.statuses, result.coverage) if x.severity == "HARD"]


def test_invalid_cover_is_not_counted():
    day = date(2027, 1, 5)
    statuses = {(1, day): "WO", (3, day): "W", (9, day): "W"}
    coverage = {
        (1, day): [(1, False)],  # not working
        (3, day): [(2, False), (3, False)],  # bp 3 is not assigned to C (and inactive)
        (9, day): [(1, False)],  # inactive employee
    }
    summary = by_bp(summarize(base(), statuses, coverage))
    i = day.day - 1
    assert summary[1]["primary"][i] == 0 and summary[1]["backup"][i] == 0
    assert summary[2]["primary"][i] == 1  # the one valid cover


def test_closed_holiday_and_specific_date_override():
    data = base(requirements=[Requirement(1, 2, specific_date=date(2027, 1, 7))])
    result = generate(data)
    summary = by_bp(summarize(data, result.statuses, result.coverage))
    assert summary[2]["required"][HOLIDAY.day - 1] == 0  # Mon-Sat except holidays: closed
    assert summary[2]["required"][date(2027, 1, 3).day - 1] == 0  # Sunday: closed
    assert summary[1]["required"][HOLIDAY.day - 1] == 1  # 365-day process runs on holidays
    assert summary[1]["required"][6] == 2  # 7 Jan override


def test_short_days_match_validator_gaps_exactly():
    """Property: a (bp, day) is short in the summary exactly when validate() raises a gap."""
    rng = random.Random(20270101)
    data = base(requirements=[Requirement(1, 2, day_of_week=6)])  # Saturdays need 2
    result = generate(data)
    days = month_days(JAN)
    for _ in range(300):
        statuses = dict(result.statuses)
        coverage = {k: list(v) for k, v in result.coverage.items()}
        for _ in range(rng.randint(0, 40)):
            statuses[(rng.choice([1, 3, 9]), rng.choice(days))] = rng.choice(["W", "WO", "L", "H", "CO"])
        for key in rng.sample(sorted(coverage), rng.randint(0, min(20, len(coverage)))):
            del coverage[key]
        for _ in range(rng.randint(0, 20)):
            coverage.setdefault((rng.choice([1, 3, 9, 77]), rng.choice(days)), []).append(
                (rng.choice([1, 2, 3]), rng.random() < 0.5))
        summary = summarize(data, statuses, coverage)
        short = {(e["brand_process_id"], days[i]) for e in summary for i in range(31)
                 if e["primary"][i] + e["backup"][i] < e["required"][i]}
        gaps = {(x.brand_process_id, x.day) for x in validate(data, statuses, coverage)
                if x.code in ("UNCOVERED_DAY", "UNDERSTAFFED")}
        assert short == gaps
        staffed, _ = staffed_by_day(data, statuses, coverage)
        for e in summary:
            for i, d in enumerate(days):
                assert e["primary"][i] + e["backup"][i] == len(staffed.get((e["brand_process_id"], d), []))
