"""Employees and pods against a real PostgreSQL database (TEST_DATABASE_URL)."""

import pytest

from tests.helpers import assert_error

pytestmark = pytest.mark.integration

MISSING_ID = 999_999_999


def new_employee(pod_id, **overrides):
    return {
        "code": "DS-9001",
        "full_name": "Integration Tester",
        "email": "integration.tester@example.com",
        "job_title": "Operations Associate",
        "pod_id": pod_id,
        **overrides,
    }


def add_roster_entry(sql, employee_id):
    roster = sql("insert into public.rosters (month, version, generated_by) values ('2027-01-01', 99, 'test') "
                 "returning id")[0]["id"]
    entry = sql(
        "insert into public.roster_entries (roster_id, roster_month, employee_id, work_date, status) "
        "values (:r, '2027-01-01', :e, '2027-01-04', 'W') returning id", r=roster, e=employee_id,
    )[0]["id"]
    return roster, entry


# --------------------------------------------------------------------------- #
# Employees
# --------------------------------------------------------------------------- #


def test_list_employees_returns_seed_data_ordered_by_code(api):
    body = api.get("/api/employees").json()
    assert body["total"] == 34
    assert [e["code"] for e in body["items"][:2]] == ["DS-1001", "DS-1002"]
    first = body["items"][0]
    assert first["pod_code"] == "ALPHA" and first["is_pod_lead"] is True


def test_employee_filters_and_pagination(api, ids):
    assert api.get("/api/employees", params={"status": "NOTICE"}).json()["total"] == 2
    alpha = api.get("/api/employees", params={"pod_id": ids("pods", "ALPHA")}).json()
    assert alpha["total"] == 8 and {e["pod_code"] for e in alpha["items"]} == {"ALPHA"}
    page = api.get("/api/employees", params={"limit": 5, "offset": 30}).json()
    assert (len(page["items"]), page["total"], page["limit"], page["offset"]) == (4, 34, 5, 30)


def test_search_is_case_insensitive_and_treats_wildcards_literally(api):
    assert api.get("/api/employees", params={"q": "MEHTA"}).json()["total"] >= 1
    # Unescaped, "%" would match every employee.
    assert api.get("/api/employees", params={"q": "%"}).json()["total"] == 0


def test_sql_injection_in_search_is_harmless(api, sql):
    response = api.get("/api/employees", params={"q": "'; drop table public.employees; --"})
    assert response.status_code == 200 and response.json()["total"] == 0
    assert sql("select count(*) as n from public.employees")[0]["n"] == 34


def test_employee_detail_includes_assignments_and_weekly_offs(api, ids, sql):
    employee_id = ids("employees", "DS-1001")
    body = api.get(f"/api/employees/{employee_id}").json()
    expected_assignments = sql("select count(*) as n from public.employee_assignments where employee_id = :e",
                               e=employee_id)[0]["n"]
    expected_rules = sql("select count(*) as n from public.weekly_off_rules where employee_id = :e",
                         e=employee_id)[0]["n"]
    assert len(body["assignments"]) == expected_assignments > 0
    assert len(body["weekly_off_rules"]) == expected_rules > 0
    assert {"brand_code", "process_code", "assignment_role"} <= set(body["assignments"][0])


def test_create_get_update_delete_employee(api, ids):
    pod_id = ids("pods", "BRAVO")
    created = api.post("/api/employees", json=new_employee(pod_id))
    assert created.status_code == 201, created.text
    employee = created.json()
    assert employee["pod_code"] == "BRAVO"
    assert (employee["status"], employee["weekly_offs_per_week"], employee["is_pod_lead"]) == ("ACTIVE", 1, False)

    fetched = api.get(f"/api/employees/{employee['id']}").json()
    assert fetched["assignments"] == [] and fetched["weekly_off_rules"] == []

    updated = api.patch(f"/api/employees/{employee['id']}", json={"job_title": "Senior Associate", "status": "NOTICE"})
    assert updated.status_code == 200
    assert (updated.json()["job_title"], updated.json()["status"]) == ("Senior Associate", "NOTICE")
    assert updated.json()["full_name"] == "Integration Tester"  # untouched

    assert api.delete(f"/api/employees/{employee['id']}").status_code == 204
    assert_error(api.get(f"/api/employees/{employee['id']}"), 404, "not_found")


def test_duplicate_code_and_email_are_409(api, ids):
    pod_id = ids("pods", "BRAVO")
    assert_error(api.post("/api/employees", json=new_employee(pod_id, code="DS-1001")), 409, "duplicate", "code")
    # Email uniqueness ignores case.
    response = api.post("/api/employees", json=new_employee(pod_id, email="AARAV.MEHTA@example.com"))
    error = assert_error(response, 409, "duplicate", "email")
    assert "aarav.mehta" not in error["message"].lower()  # no database detail echoed


def test_unknown_pod_is_422(api):
    assert_error(api.post("/api/employees", json=new_employee(MISSING_ID)), 422, "invalid_reference", "pod_id")


def test_missing_employee_is_404_for_get_patch_delete(api):
    assert_error(api.get(f"/api/employees/{MISSING_ID}"), 404, "not_found")
    assert_error(api.patch(f"/api/employees/{MISSING_ID}", json={"job_title": "X"}), 404, "not_found")
    assert_error(api.delete(f"/api/employees/{MISSING_ID}"), 404, "not_found")


def test_pod_lead_cannot_be_moved_or_deleted(api, ids):
    lead = ids("employees", "DS-1001")
    error = assert_error(api.patch(f"/api/employees/{lead}", json={"pod_id": ids("pods", "BRAVO")}), 409, "in_use")
    assert "pod lead" in error["message"]
    assert_error(api.delete(f"/api/employees/{lead}"), 409, "in_use")


def test_deleting_an_employee_cascades_to_their_assignments(api, ids, sql):
    employee_id = ids("employees", "DS-1002")
    assert sql("select count(*) as n from public.employee_assignments where employee_id = :e", e=employee_id)[0]["n"]
    assert api.delete(f"/api/employees/{employee_id}").status_code == 204
    assert sql("select count(*) as n from public.employee_assignments where employee_id = :e", e=employee_id)[0]["n"] == 0


def test_employee_in_a_saved_roster_cannot_be_deleted(api, ids, sql):
    employee_id = ids("employees", "DS-1002")
    add_roster_entry(sql, employee_id)
    error = assert_error(api.delete(f"/api/employees/{employee_id}"), 409, "in_use")
    assert "INACTIVE" in error["message"]


def test_weekly_offs_cannot_drop_below_fixed_rules(api, sql):
    row = sql("select employee_id, count(*) as n from public.weekly_off_rules where rule_type = 'FIXED' "
              "group by employee_id order by employee_id limit 1")[0]
    response = api.patch(f"/api/employees/{row['employee_id']}", json={"weekly_offs_per_week": row["n"] - 1})
    assert_error(response, 422, "invalid_input", "weekly_offs_per_week")
    assert api.patch(f"/api/employees/{row['employee_id']}", json={"weekly_offs_per_week": 3}).status_code == 200


# --------------------------------------------------------------------------- #
# Pods
# --------------------------------------------------------------------------- #


def test_list_pods_with_lead_and_counts(api):
    body = api.get("/api/pods").json()
    assert body["total"] == 5
    assert sum(p["employee_count"] for p in body["items"]) == 34
    assert sum(p["brand_count"] for p in body["items"]) == 25
    assert all(p["lead_name"] for p in body["items"])


def test_pod_lifecycle_and_lead_rules(api, ids):
    created = api.post("/api/pods", json={"code": "FOXTROT", "name": "Pod Foxtrot", "focus_area": "Pets"})
    assert created.status_code == 201, created.text
    pod = created.json()
    assert (pod["lead_employee_id"], pod["employee_count"], pod["brand_count"]) == (None, 0, 0)

    # A lead must belong to the pod.
    outsider = ids("employees", "DS-1002")
    assert_error(api.patch(f"/api/pods/{pod['id']}", json={"lead_employee_id": outsider}), 422,
                 "invalid_reference", "lead_employee_id")

    member = api.post("/api/employees", json=new_employee(pod["id"])).json()
    led = api.patch(f"/api/pods/{pod['id']}", json={"lead_employee_id": member["id"], "focus_area": None})
    assert led.status_code == 200, led.text
    assert (led.json()["lead_name"], led.json()["focus_area"], led.json()["employee_count"]) == (
        "Integration Tester", None, 1,
    )

    assert_error(api.delete(f"/api/pods/{pod['id']}"), 409, "in_use")  # still has a member
    assert api.patch(f"/api/pods/{pod['id']}", json={"lead_employee_id": None}).status_code == 200
    assert api.delete(f"/api/employees/{member['id']}").status_code == 204
    assert api.delete(f"/api/pods/{pod['id']}").status_code == 204


def test_duplicate_pod_code_and_name(api):
    assert_error(api.post("/api/pods", json={"code": "ALPHA", "name": "Another"}), 409, "duplicate", "code")
    assert_error(api.post("/api/pods", json={"code": "NEWPOD", "name": "Pod Alpha"}), 409, "duplicate", "name")


def test_pod_with_brands_and_members_cannot_be_deleted(api, ids):
    error = assert_error(api.delete(f"/api/pods/{ids('pods', 'ALPHA')}"), 409, "in_use")
    assert "Move them" in error["message"]
