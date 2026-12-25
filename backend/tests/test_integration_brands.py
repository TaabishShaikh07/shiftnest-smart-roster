"""Brands, processes and assignments against a real PostgreSQL database."""

import pytest

from tests.helpers import assert_error

pytestmark = pytest.mark.integration

MISSING_ID = 999_999_999


def test_list_brands_with_staffing_model(api):
    body = api.get("/api/brands", params={"limit": 500}).json()
    assert body["total"] == 25
    models = [b["staffing_model"] for b in body["items"]]
    assert (models.count("SINGLE_RESOURCE"), models.count("MULTI_RESOURCE")) == (20, 5)


def test_brand_filters(api, ids):
    assert api.get("/api/brands", params={"pod_id": ids("pods", "ALPHA")}).json()["total"] == 5
    assert api.get("/api/brands", params={"is_active": "false"}).json()["total"] == 0
    found = api.get("/api/brands", params={"q": "glowcraft"}).json()
    assert [b["code"] for b in found["items"]] == ["GLOWCRAFT"]


def test_brand_detail_lists_its_processes(api, ids):
    body = api.get(f"/api/brands/{ids('brands', 'GLOWCRAFT')}").json()
    assert len(body["processes"]) == body["process_count"] > 0
    process = body["processes"][0]
    assert process["calendar_type"] in {"ALL_DAYS", "DAILY_EXCEPT_HOLIDAYS", "MON_SAT_EXCEPT_HOLIDAYS"}
    assert {"min_staff", "shift_start", "shift_end", "primary_count", "backup_count"} <= set(process)


def test_brand_lifecycle(api, ids):
    created = api.post("/api/brands", json={"code": "NEWBRAND", "name": "New Brand Co", "pod_id": ids("pods", "ECHO")})
    assert created.status_code == 201, created.text
    brand = created.json()
    assert (brand["staffing_model"], brand["process_count"], brand["is_active"]) == ("UNSTAFFED", 0, True)
    updated = api.patch(f"/api/brands/{brand['id']}", json={"is_active": False, "category": "Toys"})
    assert (updated.json()["is_active"], updated.json()["category"]) == (False, "Toys")
    assert api.delete(f"/api/brands/{brand['id']}").status_code == 204
    assert_error(api.get(f"/api/brands/{brand['id']}"), 404, "not_found")


def test_brand_duplicates_and_bad_pod(api, ids):
    pod = ids("pods", "ECHO")
    assert_error(api.post("/api/brands", json={"code": "GLOWCRAFT", "name": "X Co", "pod_id": pod}),
                 409, "duplicate", "code")
    assert_error(api.post("/api/brands", json={"code": "XCO", "name": "GlowCraft D2C", "pod_id": pod}),
                 409, "duplicate", "name")
    assert_error(api.post("/api/brands", json={"code": "XCO", "name": "X Co", "pod_id": MISSING_ID}),
                 422, "invalid_reference", "pod_id")


def test_deleting_a_brand_cascades_to_its_processes_and_assignments(api, ids, sql):
    brand_id = ids("brands", "GLOWCRAFT")
    assert api.delete(f"/api/brands/{brand_id}").status_code == 204
    assert sql("select count(*) as n from public.brand_processes where brand_id = :b", b=brand_id)[0]["n"] == 0


def test_brand_in_roster_history_cannot_be_deleted(api, ids, sql):
    brand_id = ids("brands", "GLOWCRAFT")
    bp = sql("select id from public.brand_processes where brand_id = :b limit 1", b=brand_id)[0]["id"]
    roster = sql("insert into public.rosters (month, version, generated_by) values ('2027-01-01', 99, 'test') "
                 "returning id")[0]["id"]
    entry = sql("insert into public.roster_entries (roster_id, roster_month, employee_id, work_date, status) "
                "values (:r, '2027-01-01', :e, '2027-01-04', 'W') returning id",
                r=roster, e=ids("employees", "DS-1002"))[0]["id"]
    sql("insert into public.roster_assignments (roster_entry_id, brand_process_id) values (:en, :bp) returning id",
        en=entry, bp=bp)
    error = assert_error(api.delete(f"/api/brands/{brand_id}"), 409, "in_use")
    assert "inactive" in error["message"]


def test_processes_crud_and_in_use(api, ids):
    body = api.get("/api/processes").json()
    assert body["total"] == 5 and all(p["brand_count"] > 0 for p in body["items"])
    assert api.get("/api/processes", params={"priority": "CRITICAL"}).status_code == 200

    created = api.post("/api/processes", json={"code": "RTO", "name": "Return to Origin", "priority": "HIGH"})
    assert created.status_code == 201 and created.json()["brand_count"] == 0
    process_id = created.json()["id"]
    assert api.patch(f"/api/processes/{process_id}", json={"description": None}).status_code == 200
    assert_error(api.post("/api/processes", json={"code": "CS", "name": "Something"}), 409, "duplicate", "code")
    assert api.delete(f"/api/processes/{process_id}").status_code == 204

    error = assert_error(api.delete(f"/api/processes/{ids('processes', 'CS')}"), 409, "in_use")
    assert "brands" in error["message"]


def test_assignments_crud(api, ids, sql):
    body = api.get("/api/assignments", params={"limit": 500}).json()
    assert body["total"] == 153
    roles = [a["assignment_role"] for a in body["items"]]
    assert (roles.count("PRIMARY"), roles.count("BACKUP")) == (68, 85)

    employee_id = ids("employees", "DS-1002")
    free_bp = sql("select bp.id from public.brand_processes bp where not exists ("
                  " select 1 from public.employee_assignments ea"
                  " where ea.brand_process_id = bp.id and ea.employee_id = :e) order by bp.id limit 1",
                  e=employee_id)[0]["id"]
    created = api.post("/api/assignments", json={"employee_id": employee_id, "brand_process_id": free_bp,
                                                 "assignment_role": "BACKUP"})
    assert created.status_code == 201, created.text
    assignment = created.json()
    assert assignment["employee_code"] == "DS-1002" and assignment["assignment_role"] == "BACKUP"

    filtered = api.get("/api/assignments", params={"employee_id": employee_id, "brand_process_id": free_bp}).json()
    assert [a["id"] for a in filtered["items"]] == [assignment["id"]]

    assert_error(api.post("/api/assignments", json={"employee_id": employee_id, "brand_process_id": free_bp}),
                 409, "duplicate", "brand_process_id")
    assert_error(api.post("/api/assignments", json={"employee_id": employee_id, "brand_process_id": MISSING_ID}),
                 422, "invalid_reference", "brand_process_id")
    assert_error(api.post("/api/assignments", json={"employee_id": MISSING_ID, "brand_process_id": free_bp}),
                 422, "invalid_reference", "employee_id")

    changed = api.patch(f"/api/assignments/{assignment['id']}", json={"assignment_role": "PRIMARY"})
    assert changed.json()["assignment_role"] == "PRIMARY"
    assert api.delete(f"/api/assignments/{assignment['id']}").status_code == 204
    assert_error(api.get(f"/api/assignments/{assignment['id']}"), 404, "not_found")
