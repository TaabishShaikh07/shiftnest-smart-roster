"""Brand processes, coverage requirements and roster scheduling against a real PostgreSQL database."""

import pytest

from tests.helpers import assert_error

pytestmark = pytest.mark.integration

JAN = "2027-01-01"


def test_brand_process_and_coverage_crud(api, sql):
    listed = api.get("/api/brand-processes").json()
    assert listed["total"] == 65
    # A (brand, process) pair the seed does not have.
    pair = sql("select b.id as brand, pr.id as process from public.brands b cross join public.processes pr"
               " where not exists (select 1 from public.brand_processes bp where bp.brand_id = b.id"
               " and bp.process_id = pr.id) order by b.code, pr.code limit 1")[0]
    brand, process = pair["brand"], pair["process"]
    created = api.post("/api/brand-processes", json={"brand_id": brand, "process_id": process,
                                                     "calendar_type": "MON_SAT_EXCEPT_HOLIDAYS", "min_staff": 2})
    assert created.status_code == 201, created.text
    bp = created.json()
    assert bp["brand_id"] == brand and bp["primary_count"] == 0
    assert_error(api.post("/api/brand-processes", json={"brand_id": brand, "process_id": process,
                                                        "calendar_type": "ALL_DAYS"}), 409, "duplicate")
    assert_error(api.patch(f"/api/brand-processes/{bp['id']}", json={"shift_start": "19:00"}), 422, "invalid_input")
    assert api.patch(f"/api/brand-processes/{bp['id']}", json={"min_staff": 3}).json()["min_staff"] == 3

    req = api.post("/api/coverage-requirements", json={"brand_process_id": bp["id"], "day_of_week": 6,
                                                       "min_staff": 4, "reason": "Saturday peak"})
    assert req.status_code == 201, req.text
    assert_error(api.post("/api/coverage-requirements", json={"brand_process_id": bp["id"], "day_of_week": 1,
                                                              "specific_date": JAN, "min_staff": 1, "reason": "x"}),
                 422, "validation_error")
    assert api.get(f"/api/coverage-requirements?brand_process_id={bp['id']}").json()["total"] == 1
    assert api.get("/api/coverage-requirements").json()["total"] == 6  # 5 seeded + 1
    assert api.delete(f"/api/brand-processes/{bp['id']}").status_code == 204  # cascades the requirement
    assert api.get("/api/coverage-requirements").json()["total"] == 5


def _generate(api, **body):
    response = api.post("/api/rosters/generate", json={"month": JAN, **body})
    assert response.status_code == 201, response.text
    return response.json()


def test_generate_roster_respects_seed_rules(api, sql):
    roster = _generate(api)
    assert roster["version"] == 1 and roster["status"] == "DRAFT" and roster["days_in_month"] == 31
    rows = {r["employee_code"]: r for r in roster["rows"]}
    assert len(rows) == 34
    # Approved seed leave: DS-1002 PLANNED 2027-01-12..14.
    assert rows["DS-1002"]["statuses"][11:14] == ["L", "L", "L"]
    # FIXED weekly offs are always honoured.
    for r in sql("select e.code, w.day_of_week from public.weekly_off_rules w join public.employees e"
                 " on e.id = w.employee_id where w.rule_type = 'FIXED'"):
        # 2027-01-03 is a Sunday (dow 0); day index = 2 + dow, first week.
        day_index = 2 + r["day_of_week"]
        assert rows[r["code"]]["statuses"][day_index] in ("WO", "L"), r
    # Coverage rows exist and every issue code is one the validator defines.
    assert sql("select count(*) as n from public.roster_assignments ra join public.roster_entries re"
               " on re.id = ra.roster_entry_id where re.roster_id = :r", r=roster["id"])[0]["n"] > 0
    codes = {i["issue_code"] for i in roster["issues"]}
    assert codes <= {"UNCOVERED_DAY", "UNDERSTAFFED", "LEAVE_CONFLICT", "FIXED_OFF_WORKED", "INVALID_ASSIGNMENT",
                     "INSUFFICIENT_REST", "PREFERRED_OFF_WORKED", "BACKUP_COVER"}
    assert not {"LEAVE_CONFLICT", "FIXED_OFF_WORKED", "INVALID_ASSIGNMENT"} & codes
    # Deterministic: a second generation without manual edits gives the same grid.
    again = _generate(api)
    assert again["version"] == 2 and again["based_on_roster_id"] == roster["id"]
    assert [r["statuses"] for r in again["rows"]] == [r["statuses"] for r in roster["rows"]]


def test_manual_edit_is_validated_and_survives_regeneration(api, ids):
    roster = _generate(api)
    emp = ids("employees", "DS-1002")
    edited = api.patch(f"/api/rosters/{roster['id']}/entries",
                       json={"employee_id": emp, "work_date": "2027-01-12", "status": "W", "note": "Client escalation"})
    assert edited.status_code == 200, edited.text
    body = edited.json()
    row = next(r for r in body["rows"] if r["employee_code"] == "DS-1002")
    assert row["statuses"][11] == "W" and 12 in row["manual_days"]
    # Working on approved leave is flagged as a HARD conflict, not silently fixed.
    assert any(i["issue_code"] == "LEAVE_CONFLICT" and i["employee_code"] == "DS-1002" for i in body["issues"])

    regenerated = _generate(api)
    row = next(r for r in regenerated["rows"] if r["employee_code"] == "DS-1002")
    assert row["statuses"][11] == "W" and 12 in row["manual_days"]
    assert regenerated["summary"]["manual_cells"] == 1

    changes = api.get(f"/api/rosters/{regenerated['id']}/changes").json()
    assert changes[0]["change_type"] == "REGENERATED"
    assert changes[0]["new_value"]["preserved_manual_cells"] == 1

    fresh = _generate(api, preserve_manual=False)
    assert next(r for r in fresh["rows"] if r["employee_code"] == "DS-1002")["statuses"][11] == "L"
    assert_error(api.patch(f"/api/rosters/{roster['id']}/entries",
                           json={"employee_id": emp, "work_date": "2027-02-01", "status": "W"}), 422, "invalid_input")


def test_publish_blocks_hard_conflicts_unless_forced(api, ids):
    roster = _generate(api)
    emp = ids("employees", "DS-1002")
    api.patch(f"/api/rosters/{roster['id']}/entries", json={"employee_id": emp, "work_date": "2027-01-12", "status": "W"})
    assert_error(api.post(f"/api/rosters/{roster['id']}/publish", json={}), 409, "hard_conflicts")
    published = api.post(f"/api/rosters/{roster['id']}/publish", json={"force": True})
    assert published.status_code == 200 and published.json()["status"] == "PUBLISHED"
    assert_error(api.patch(f"/api/rosters/{roster['id']}/entries",
                           json={"employee_id": emp, "work_date": "2027-01-13", "status": "W"}), 409, "roster_conflict")
    assert api.get(f"/api/rosters/latest?month={JAN}").json()["id"] == roster["id"]


def test_change_impact_suggests_backups(api, ids):
    roster = _generate(api)
    # Remove every primary of one single-resource brand process for a day and ask for the impact.
    target = next(r for r in roster["rows"] if r["employee_code"] == "DS-1001")
    day = target["statuses"].index("W") + 1
    impact = api.get(f"/api/rosters/{roster['id']}/impact",
                     params={"employee_id": ids("employees", "DS-1001"),
                             "start_date": f"2027-01-{day:02d}", "end_date": f"2027-01-{day:02d}"})
    assert impact.status_code == 200, impact.text
    result = impact.json()
    for gap in result["new_gaps"]:
        assert gap["code"] in ("UNCOVERED_DAY", "UNDERSTAFFED")
        assert "DS-1001" not in gap["suggested_backups"]
    assert_error(api.get(f"/api/rosters/{roster['id']}/impact",
                         params={"employee_id": 1, "start_date": "2027-01-05", "end_date": "2027-01-04"}),
                 422, "invalid_input")


def test_seed_roster_demonstrates_backup_cover(api, sql):
    """Brand-level cross-training lets backups fill single owners' days off."""
    assert sql("select count(*) as n from public.brand_processes bp where bp.is_active"
               " and (select count(*) from public.employee_assignments ea where ea.brand_process_id = bp.id) = 1"
               " and not exists (select 1 from public.employee_assignments ea join public.employees e"
               " on e.id = ea.employee_id where ea.brand_process_id = bp.id and ea.assignment_role = 'BACKUP'"
               " and e.status = 'ACTIVE')")[0]["n"] == 0
    roster = _generate(api)
    codes = [i["issue_code"] for i in roster["issues"]]
    assert codes.count("BACKUP_COVER") > 50  # backups really are rostered
    gaps = [i for i in roster["issues"] if i["issue_code"] in ("UNCOVERED_DAY", "UNDERSTAFFED")]
    assert len(gaps) <= 3, [g["message"] for g in gaps]  # was 75 before cross-training
    for gap in gaps:  # what remains is reported, never hidden
        assert gap["severity"] == "HARD" and gap["details"]["staffed"] < gap["details"]["required"]


def test_acknowledge_issue_persists_and_unblocks_publish(api, ids):
    roster = _generate(api)
    emp = ids("employees", "DS-1002")
    body = api.patch(f"/api/rosters/{roster['id']}/entries",
                     json={"employee_id": emp, "work_date": "2027-01-12", "status": "W"}).json()
    hard = [i for i in body["issues"] if i["severity"] == "HARD" and i["status"] == "OPEN"]
    assert hard
    url = f"/api/rosters/{roster['id']}/issues"
    assert_error(api.patch(f"{url}/{hard[0]['id']}", json={"status": "ACKNOWLEDGED"}), 422, "invalid_input")
    assert_error(api.patch(f"{url}/999999", json={"status": "RESOLVED", "resolution_note": "x"}), 404, "not_found")
    for issue in hard:
        r = api.patch(f"{url}/{issue['id']}", json={"status": "ACKNOWLEDGED", "resolution_note": "Client approved"})
        assert r.status_code == 200, r.text
    # Re-validation keeps the decisions and does not raise the same issues again.
    after = api.post(f"/api/rosters/{roster['id']}/validate").json()
    assert after["summary"]["open_hard"] == 0
    acked = [i for i in after["issues"] if i["status"] == "ACKNOWLEDGED"]
    assert len(acked) == len(hard) and acked[0]["resolution_note"] == "Client approved"
    assert api.post(f"/api/rosters/{roster['id']}/publish", json={}).status_code == 200
    kinds = [c["change_type"] for c in api.get(f"/api/rosters/{roster['id']}/changes").json()]
    assert kinds.count("ISSUE_ACKNOWLEDGED") == len(hard)
