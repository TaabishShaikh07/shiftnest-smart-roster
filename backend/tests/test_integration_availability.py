"""Weekly-off rules, leaves, holidays and comp-offs against a real PostgreSQL database."""

import pytest

from tests.helpers import assert_error

pytestmark = pytest.mark.integration

MISSING_ID = 999_999_999


# --------------------------------------------------------------------------- #
# Weekly-off rules
# --------------------------------------------------------------------------- #


def test_weekly_off_rules_crud(api, sql):
    assert api.get("/api/weekly-off-rules").json()["total"] == 38
    # An employee with no rule on Wednesday (3).
    employee_id = sql("select e.id from public.employees e where not exists (select 1 from public.weekly_off_rules w"
                      " where w.employee_id = e.id and w.day_of_week = 3) order by e.id limit 1")[0]["id"]
    created = api.post("/api/weekly-off-rules",
                       json={"employee_id": employee_id, "day_of_week": 3, "rule_type": "PREFERRED"})
    assert created.status_code == 201, created.text
    rule = created.json()
    assert_error(api.post("/api/weekly-off-rules",
                          json={"employee_id": employee_id, "day_of_week": 3, "rule_type": "FIXED"}),
                 409, "duplicate", "day_of_week")
    moved = api.patch(f"/api/weekly-off-rules/{rule['id']}", json={"day_of_week": 3})
    assert moved.status_code == 200
    assert api.delete(f"/api/weekly-off-rules/{rule['id']}").status_code == 204
    assert_error(api.get(f"/api/weekly-off-rules/{rule['id']}"), 404, "not_found")


def test_fixed_rules_cannot_exceed_contracted_offs(api, sql):
    # An employee on a six-day week (1 off) who already has a FIXED rule.
    row = sql("select w.employee_id, w.day_of_week from public.weekly_off_rules w"
              " join public.employees e on e.id = w.employee_id"
              " where w.rule_type = 'FIXED' and e.weekly_offs_per_week = 1 order by w.id limit 1")[0]
    other_day = (row["day_of_week"] + 3) % 7
    response = api.post("/api/weekly-off-rules",
                        json={"employee_id": row["employee_id"], "day_of_week": other_day, "rule_type": "FIXED"})
    assert_error(response, 422, "invalid_input", "rule_type")
    # PREFERRED is allowed, but turning it into FIXED is not.
    preferred = api.post("/api/weekly-off-rules",
                         json={"employee_id": row["employee_id"], "day_of_week": other_day, "rule_type": "PREFERRED"})
    assert preferred.status_code == 201
    assert_error(api.patch(f"/api/weekly-off-rules/{preferred.json()['id']}", json={"rule_type": "FIXED"}),
                 422, "invalid_input", "rule_type")


def test_weekly_off_rule_for_unknown_employee(api):
    response = api.post("/api/weekly-off-rules", json={"employee_id": MISSING_ID, "day_of_week": 1, "rule_type": "PREFERRED"})
    assert_error(response, 422, "invalid_reference", "employee_id")


# --------------------------------------------------------------------------- #
# Leaves
# --------------------------------------------------------------------------- #


def test_list_and_filter_leaves(api):
    assert api.get("/api/leaves").json()["total"] == 12
    assert api.get("/api/leaves", params={"status": "APPROVED"}).json()["total"] == 8
    window = api.get("/api/leaves", params={"from_date": "2027-01-01", "to_date": "2027-01-31"}).json()
    assert all(l["end_date"] >= "2027-01-01" and l["start_date"] <= "2027-01-31" for l in window["items"])


def test_leave_lifecycle_and_decision_time(api, ids):
    employee_id = ids("employees", "DS-1003")
    created = api.post("/api/leaves", json={"employee_id": employee_id, "leave_type": "PLANNED",
                                            "start_date": "2027-06-07", "end_date": "2027-06-09", "reason": "Family"})
    assert created.status_code == 201, created.text
    leave = created.json()
    assert (leave["status"], leave["decided_at"], leave["days"]) == ("PENDING", None, 3)

    approved = api.patch(f"/api/leaves/{leave['id']}", json={"status": "APPROVED"}).json()
    assert approved["status"] == "APPROVED" and approved["decided_at"] is not None
    again = api.patch(f"/api/leaves/{leave['id']}", json={"status": "APPROVED", "reason": "Family event"}).json()
    assert again["decided_at"] == approved["decided_at"]  # unchanged status keeps its decision time
    reopened = api.patch(f"/api/leaves/{leave['id']}", json={"status": "PENDING"}).json()
    assert reopened["decided_at"] is None

    assert api.delete(f"/api/leaves/{leave['id']}").status_code == 204
    assert_error(api.get(f"/api/leaves/{leave['id']}"), 404, "not_found")


def test_recording_an_approved_leave_sets_decided_at(api, ids):
    body = {"employee_id": ids("employees", "DS-1003"), "leave_type": "SICK",
            "start_date": "2027-07-01", "end_date": "2027-07-01", "status": "APPROVED"}
    created = api.post("/api/leaves", json=body)
    assert created.status_code == 201 and created.json()["decided_at"] is not None


def test_overlapping_live_leave_is_409(api, sql):
    existing = sql("select employee_id, start_date, end_date from public.leaves where status = 'APPROVED' limit 1")[0]
    body = {"employee_id": existing["employee_id"], "leave_type": "CASUAL",
            "start_date": existing["start_date"].isoformat(), "end_date": existing["end_date"].isoformat()}
    assert_error(api.post("/api/leaves", json=body), 409, "overlap", "start_date")


def test_rejected_leave_does_not_block_a_new_request(api, sql):
    rejected = sql("select employee_id, start_date, end_date from public.leaves where status = 'REJECTED' limit 1")[0]
    body = {"employee_id": rejected["employee_id"], "leave_type": "CASUAL",
            "start_date": rejected["start_date"].isoformat(), "end_date": rejected["end_date"].isoformat()}
    assert api.post("/api/leaves", json=body).status_code == 201


def test_partial_update_cannot_put_end_before_start(api, sql):
    leave = sql("select id, start_date from public.leaves order by id limit 1")[0]
    response = api.patch(f"/api/leaves/{leave['id']}", json={"end_date": "2000-01-01"})
    assert_error(response, 422, "invalid_input", "end_date")


def test_leave_for_unknown_employee_and_missing_leave(api):
    body = {"employee_id": MISSING_ID, "leave_type": "SICK", "start_date": "2027-07-01", "end_date": "2027-07-01"}
    assert_error(api.post("/api/leaves", json=body), 422, "invalid_reference", "employee_id")
    assert_error(api.patch(f"/api/leaves/{MISSING_ID}", json={"status": "APPROVED"}), 404, "not_found")


# --------------------------------------------------------------------------- #
# Public holidays
# --------------------------------------------------------------------------- #


def test_holidays_crud(api):
    assert api.get("/api/holidays").json()["total"] == 8
    year = api.get("/api/holidays", params={"year": 2027}).json()
    assert year["total"] == 6
    assert [h["holiday_date"] for h in year["items"]] == sorted(h["holiday_date"] for h in year["items"])

    created = api.post("/api/holidays", json={"holiday_date": "2027-03-22", "name": "Holi"})
    assert created.status_code == 201, created.text
    holiday = created.json()
    assert holiday["day_of_week"] == 1  # Monday
    assert_error(api.post("/api/holidays", json={"holiday_date": "2027-03-22", "name": "Duplicate"}),
                 409, "duplicate", "holiday_date")
    assert api.patch(f"/api/holidays/{holiday['id']}", json={"name": "Holi (Dhulandi)"}).json()["name"] == "Holi (Dhulandi)"
    assert api.delete(f"/api/holidays/{holiday['id']}").status_code == 204
    assert_error(api.delete(f"/api/holidays/{holiday['id']}"), 404, "not_found")


# --------------------------------------------------------------------------- #
# Comp-offs
# --------------------------------------------------------------------------- #


def test_comp_off_lifecycle(api, ids):
    employee_id = ids("employees", "DS-1003")
    assert api.get("/api/comp-offs").json()["total"] == 4
    created = api.post("/api/comp-offs", json={"employee_id": employee_id, "earned_on": "2027-01-26",
                                               "earned_reason": "Worked Republic Day", "expires_on": "2027-02-25"})
    assert created.status_code == 201, created.text
    comp_off = created.json()
    assert (comp_off["status"], comp_off["scheduled_for"]) == ("EARNED", None)

    assert_error(api.post("/api/comp-offs", json={"employee_id": employee_id, "earned_on": "2027-01-26",
                                                  "earned_reason": "Again", "expires_on": "2027-02-25"}),
                 409, "duplicate", "earned_on")

    # Partial updates are checked against the stored values by the database.
    assert_error(api.patch(f"/api/comp-offs/{comp_off['id']}", json={"status": "APPROVED"}),
                 422, "invalid_input", "scheduled_for")
    assert_error(api.patch(f"/api/comp-offs/{comp_off['id']}", json={"scheduled_for": "2027-03-01"}),
                 422, "invalid_input", "scheduled_for")

    scheduled = api.patch(f"/api/comp-offs/{comp_off['id']}", json={"status": "APPROVED", "scheduled_for": "2027-02-01"})
    assert scheduled.status_code == 200 and scheduled.json()["scheduled_for"] == "2027-02-01"
    assert api.delete(f"/api/comp-offs/{comp_off['id']}").status_code == 204


def test_two_comp_offs_cannot_be_taken_on_the_same_day(api, ids):
    employee_id = ids("employees", "DS-1003")
    for earned in ("2027-01-26", "2027-01-27"):
        response = api.post("/api/comp-offs", json={"employee_id": employee_id, "earned_on": earned,
                                                    "earned_reason": "Holiday work", "expires_on": "2027-02-25",
                                                    "status": "APPROVED", "scheduled_for": "2027-02-05"})
        if earned == "2027-01-26":
            assert response.status_code == 201, response.text
        else:
            assert_error(response, 409, "duplicate", "scheduled_for")


def test_comp_off_for_unknown_employee(api):
    response = api.post("/api/comp-offs", json={"employee_id": MISSING_ID, "earned_on": "2027-01-26",
                                                "earned_reason": "Worked", "expires_on": "2027-02-25"})
    assert_error(response, 422, "invalid_reference", "employee_id")
