"""Unit tests for the scheduling engine and the independent validator (no database)."""

from datetime import date

from app.scheduling.engine import (
    Assignment,
    BrandProcess,
    Employee,
    Requirement,
    RosterInput,
    WeeklyOffRule,
    generate,
    required_staff,
)
from app.scheduling.validator import validate

JAN = date(2027, 1, 1)  # Friday; 31 days
HOLIDAY = date(2027, 1, 26)  # Tuesday


def base(**over) -> RosterInput:
    """Brand process 1 (365 days, min 1) with primaries A and B and backup C;
    brand process 2 (Mon-Sat except holidays) with primary C."""
    data = RosterInput(
        month=JAN,
        employees=[Employee(1, "A"), Employee(2, "B"), Employee(3, "C"), Employee(9, "Z", status="INACTIVE")],
        brand_processes=[BrandProcess(1, "ALL_DAYS", 1, label="Brand1/CS"),
                         BrandProcess(2, "MON_SAT_EXCEPT_HOLIDAYS", 1, label="Brand2/OM")],
        assignments=[Assignment(1, 1, "PRIMARY"), Assignment(2, 1, "PRIMARY"), Assignment(3, 1, "BACKUP"),
                     Assignment(3, 2, "PRIMARY"), Assignment(9, 1, "PRIMARY")],
        holidays={HOLIDAY},
    )
    for key, value in over.items():
        setattr(data, key, value)
    return data


def hard(issues):
    return [i for i in issues if i.severity == "HARD"]


def test_calendar_rules_and_requirements():
    need = required_staff(base(requirements=[Requirement(1, 3, day_of_week=6),  # Saturdays need 3
                                             Requirement(2, 2, specific_date=date(2027, 1, 3)),  # opens a Sunday
                                             Requirement(1, 0, specific_date=date(2027, 1, 1))]))  # closed
    assert (1, date(2027, 1, 1)) not in need
    assert need[(1, date(2027, 1, 2))] == 3  # Saturday
    assert need[(1, HOLIDAY)] == 1  # ALL_DAYS works on holidays
    assert (2, HOLIDAY) not in need  # Mon-Sat except holidays
    assert (2, date(2027, 1, 10)) not in need  # Sunday
    assert need[(2, date(2027, 1, 3))] == 2


def test_generation_is_deterministic_and_complete():
    first, second = generate(base()), generate(base())
    assert first.statuses == second.statuses and first.coverage == second.coverage
    assert len(first.statuses) == 3 * 31  # inactive employee excluded
    assert all(emp != 9 for emp, _ in first.statuses)


def test_leave_comp_off_fixed_off_and_holiday():
    data = base(
        leave_days={(1, date(2027, 1, d)) for d in (11, 12)},
        comp_off_days={(2, date(2027, 1, 20))},
        weekly_off_rules=[WeeklyOffRule(3, 0, "FIXED")],
    )
    s = generate(data).statuses
    assert s[(1, date(2027, 1, 11))] == "L"
    assert s[(2, date(2027, 1, 20))] == "CO"
    assert all(s[(3, d)] == "WO" for d in (date(2027, 1, 3), date(2027, 1, 10)))
    # C's primary process is closed on the holiday -> H; brand process 1 still needs someone.
    assert s[(3, HOLIDAY)] == "H"
    assert "W" in (s[(1, HOLIDAY)], s[(2, HOLIDAY)])


def test_weekly_offs_respect_preference_and_coverage():
    data = base(weekly_off_rules=[WeeklyOffRule(1, 3, "PREFERRED"), WeeklyOffRule(2, 3, "PREFERRED")])
    result = generate(data)
    s = result.statuses
    wednesdays = [date(2027, 1, d) for d in (6, 13, 20, 27)]
    # Only one of A/B can take Wednesday off without leaving brand process 1 unstaffed
    # (backup C stays available, so actually both may go): never zero cover on a day.
    issues = validate(data, s, result.coverage)
    assert not [i for i in hard(issues) if i.code in ("UNCOVERED_DAY", "UNDERSTAFFED")]
    assert any(s[(1, d)] == "WO" for d in wednesdays)
    # Every full week gives each employee their one contracted off.
    assert not [i for i in issues if i.code == "INSUFFICIENT_REST"]


def test_backup_covers_when_primaries_are_away():
    data = base(leave_days={(e, date(2027, 1, 14)) for e in (1, 2)})
    result = generate(data)
    assert (1, True) in result.coverage[(3, date(2027, 1, 14))]
    issues = validate(data, result.statuses, result.coverage)
    assert any(i.code == "BACKUP_COVER" and i.day == date(2027, 1, 14) for i in issues)
    assert not hard(issues)


def test_gap_is_reported_with_backup_suggestions_not_hidden():
    data = base(leave_days={(e, date(2027, 1, 14)) for e in (1, 2, 3)})
    result = generate(data)
    gaps = [i for i in validate(data, result.statuses, result.coverage) if i.code == "UNCOVERED_DAY"]
    assert [(g.brand_process_id, g.day) for g in gaps] == [(1, date(2027, 1, 14)), (2, date(2027, 1, 14))]
    assert gaps[0].details["suggested_backups"] == []  # everyone is on leave


def test_understaffing_suggests_backups():
    data = base(requirements=[Requirement(1, 4, day_of_week=2)])  # Tuesdays need 4; only 3 people
    result = generate(data)
    issue = next(i for i in validate(data, result.statuses, result.coverage) if i.code == "UNDERSTAFFED")
    assert issue.details["required"] == 4 and issue.severity == "HARD"


def test_locked_cells_are_preserved_and_validated():
    locked = {(1, date(2027, 1, 11)): "W", (2, date(2027, 1, 12)): "WO"}
    data = base(locked=locked, leave_days={(1, date(2027, 1, 11))}, weekly_off_rules=[WeeklyOffRule(3, 2, "FIXED")])
    result = generate(data)
    assert result.statuses[(1, date(2027, 1, 11))] == "W"  # manual edit kept over leave...
    assert result.statuses[(2, date(2027, 1, 12))] == "WO"
    codes = {i.code for i in validate(data, result.statuses, result.coverage)}
    assert "LEAVE_CONFLICT" in codes  # ...and flagged as a hard conflict, never silently fixed


def test_validator_catches_manual_breakage():
    data = base(weekly_off_rules=[WeeklyOffRule(3, 0, "FIXED")])
    result = generate(data)
    statuses = dict(result.statuses)
    sunday = date(2027, 1, 3)
    statuses[(3, sunday)] = "W"  # C works a fixed Sunday off
    coverage = dict(result.coverage)
    coverage[(2, date(2027, 1, 4))] = [(2, False)]  # B covers brand process 2 without an assignment
    codes = {(i.code, i.employee_id) for i in validate(data, statuses, coverage)}
    assert ("FIXED_OFF_WORKED", 3) in codes
    assert ("INVALID_ASSIGNMENT", 2) in codes
