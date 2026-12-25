"""Saved-roster coverage in the roster response, against a real PostgreSQL database (seed data).

Every test runs in a transaction that is rolled back; nothing is published.
"""

from datetime import date

import pytest

from app.services.rosters import RosterService
from tests.conftest import TEST_PASSWORD

pytestmark = pytest.mark.integration

DEC = "2026-12-01"
JAN = "2027-01-01"
GAP_CODES = ("UNCOVERED_DAY", "UNDERSTAFFED")


def _generate(api, month):
    response = api.post("/api/rosters/generate", json={"month": month})
    assert response.status_code == 201, response.text
    return response.json()


def _bp_ids(sql, brand_code, process_code=None):
    rows = sql("select bp.id from public.brand_processes bp join public.brands b on b.id = bp.brand_id"
               " join public.processes p on p.id = bp.process_id where b.code = :b"
               " and (cast(:p as text) is null or p.code = cast(:p as text)) and bp.is_active order by bp.id",
               b=brand_code, p=process_code)
    return [r["id"] for r in rows]


def _short_days(coverage, month_start):
    return {(e["brand_process_id"], f"{month_start[:8]}{i + 1:02d}")
            for e in coverage for i in range(len(e["required"]))
            if e["primary"][i] + e["backup"][i] < e["required"][i]}


def test_roster_response_carries_coverage_matching_validator_gaps(api, sql):
    roster = _generate(api, DEC)
    coverage = roster["coverage"]
    active = sql("select count(*) as n from public.brand_processes where is_active")[0]["n"]
    assert len(coverage) == active == 65
    assert all(len(e["required"]) == len(e["primary"]) == len(e["backup"]) == 31 for e in coverage)
    gaps = {(i["brand_process_id"], str(i["issue_date"])) for i in roster["issues"] if i["issue_code"] in GAP_CODES}
    assert _short_days(coverage, DEC) == gaps  # same rule as the validator
    assert roster["summary"]["open_hard"] == 0


SECOND_BRAND_BACKUP_DAYS = {"CHARGEUP": 5, "VELVETSKIN": 4, "CLAYKILN": 1, "STRIDELAB": 1, "ZENLEAF": 1}


def test_second_brands_of_two_brand_owners_are_fully_covered_with_backups(api, sql):
    """The five brands the browser showed at 0%: fully staffed, some days by a backup."""
    coverage = {e["brand_process_id"]: e for e in _generate(api, DEC)["coverage"]}  # one generation
    for brand, backup_days in SECOND_BRAND_BACKUP_DAYS.items():
        entries = [coverage[bp] for bp in _bp_ids(sql, brand)]
        assert entries, brand
        for e in entries:
            assert all(p + b >= r for p, b, r in zip(e["primary"], e["backup"], e["required"], strict=True)), brand
        days_with_backup = {i for e in entries for i, b in enumerate(e["backup"]) if b > 0}
        assert len(days_with_backup) == backup_days, brand


def test_republic_day_understaffing_shows_in_coverage(api, sql):
    roster = _generate(api, JAN)
    (glowcraft_cs,) = _bp_ids(sql, "GLOWCRAFT", "CS")
    entry = next(e for e in roster["coverage"] if e["brand_process_id"] == glowcraft_cs)
    assert entry["required"][25] == 2 and entry["primary"][25] + entry["backup"][25] == 1
    issue = next(i for i in roster["issues"]
                 if i["brand_process_id"] == glowcraft_cs and str(i["issue_date"]) == "2027-01-26")
    assert issue["issue_code"] == "UNDERSTAFFED" and issue["details"]["staffed"] == 1


def test_cell_edit_updates_that_days_coverage_and_matches_a_fresh_read(api, sql, ids):
    roster = _generate(api, DEC)
    owner = ids("employees", "DS-1032")
    row = next(r for r in roster["rows"] if r["employee_code"] == "DS-1032")
    day = next(i for i, s in enumerate(row["statuses"]) if s == "W" and i != 24) + 1
    (charge_cs,) = _bp_ids(sql, "CHARGEUP", "CS")
    before = next(e for e in roster["coverage"] if e["brand_process_id"] == charge_cs)
    assert before["primary"][day - 1] == 1

    edited = api.patch(f"/api/rosters/{roster['id']}/entries",
                       json={"employee_id": owner, "work_date": f"2026-12-{day:02d}", "status": "WO"})
    assert edited.status_code == 200, edited.text
    after = next(e for e in edited.json()["coverage"] if e["brand_process_id"] == charge_cs)
    assert after["primary"][day - 1] == 0  # the owner no longer covers it
    # The edit response (state reused from re-validation) equals a fresh read.
    fresh = api.get(f"/api/rosters/{roster['id']}").json()
    assert edited.json()["coverage"] == fresh["coverage"]
    validated = api.post(f"/api/rosters/{roster['id']}/validate").json()
    assert validated["coverage"] == fresh["coverage"]


def test_coverage_uses_the_current_coverage_rules(api, sql):
    roster = _generate(api, DEC)
    (charge_cs,) = _bp_ids(sql, "CHARGEUP", "CS")
    created = api.post("/api/coverage-requirements", json={
        "brand_process_id": charge_cs, "specific_date": "2026-12-10", "min_staff": 3, "reason": "Launch day"})
    assert created.status_code == 201, created.text
    entry = next(e for e in api.get(f"/api/rosters/{roster['id']}").json()["coverage"]
                 if e["brand_process_id"] == charge_cs)
    assert entry["required"][9] == 3  # read with today's rules, not the rules at generation


def test_viewer_can_read_roster_coverage(anon_api, make_user, test_transaction):
    RosterService(test_transaction).generate(date(2026, 12, 1), "Test generator")
    user = make_user("VIEWER")
    assert anon_api.post("/api/auth/login", json={"username": user, "password": TEST_PASSWORD}).status_code == 200
    response = anon_api.get(f"/api/rosters/latest?month={DEC}")
    assert response.status_code == 200, response.text
    assert len(response.json()["coverage"]) == 65
    # Viewers still cannot change a roster.
    assert anon_api.post("/api/rosters/generate", json={"month": DEC}).status_code == 403
