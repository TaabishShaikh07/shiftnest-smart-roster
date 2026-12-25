"""Invalid requests are rejected with 422 before any database access.

``client_without_db`` fails the test if a request reaches the database.
"""

import pytest

from tests.helpers import assert_error

VALID_EMPLOYEE = {
    "code": "DS-2001",
    "full_name": "Test Person",
    "email": "test.person@example.com",
    "job_title": "Operations Associate",
    "pod_id": 1,
}


def test_missing_fields_are_listed(client_without_db):
    error = assert_error(client_without_db.post("/api/employees", json={}), 422, "validation_error")
    fields = {d["field"] for d in error["details"]}
    assert {"code", "full_name", "email", "job_title", "pod_id"} <= fields


@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"code": "ds-2001"}, "code"),  # lowercase
        ({"code": "X"}, "code"),  # too short
        ({"email": "not-an-email"}, "email"),
        ({"full_name": "   "}, "full_name"),  # only whitespace
        ({"pod_id": 0}, "pod_id"),
        ({"status": "FIRED"}, "status"),
        ({"weekly_offs_per_week": 5}, "weekly_offs_per_week"),
    ],
)
def test_invalid_employee_fields(client_without_db, change, field):
    response = client_without_db.post("/api/employees", json={**VALID_EMPLOYEE, **change})
    assert_error(response, 422, "validation_error", field=field)


def test_unknown_fields_are_rejected(client_without_db):
    # Prevents both typos and clients setting server-managed columns such as id.
    response = client_without_db.post("/api/employees", json={**VALID_EMPLOYEE, "id": 99})
    assert_error(response, 422, "validation_error", field="id")


def test_server_managed_leave_fields_cannot_be_sent(client_without_db):
    response = client_without_db.patch("/api/leaves/1", json={"decided_at": "2027-01-01T00:00:00Z"})
    assert_error(response, 422, "validation_error")


def test_empty_patch_is_rejected(client_without_db):
    error = assert_error(client_without_db.patch("/api/employees/1", json={}), 422, "validation_error")
    assert "at least one field" in error["message"]


def test_null_for_a_required_column_is_rejected(client_without_db):
    error = assert_error(
        client_without_db.patch("/api/employees/1", json={"full_name": None}), 422, "validation_error"
    )
    assert "cannot be null" in error["message"]


@pytest.mark.parametrize("bad_id", ["0", "-1", "abc", "9223372036854775808"])
def test_invalid_path_ids(client_without_db, bad_id):
    assert_error(client_without_db.get(f"/api/employees/{bad_id}"), 422, "validation_error", field="employee_id")


@pytest.mark.parametrize(
    "params", [{"limit": 0}, {"limit": 501}, {"offset": -1}, {"status": "FIRED"}, {"pod_id": 0}]
)
def test_invalid_list_parameters(client_without_db, params):
    assert_error(client_without_db.get("/api/employees", params=params), 422, "validation_error")


def test_leave_end_before_start(client_without_db):
    body = {"employee_id": 1, "leave_type": "SICK", "start_date": "2027-01-10", "end_date": "2027-01-09"}
    error = assert_error(client_without_db.post("/api/leaves", json=body), 422, "validation_error", field="end_date")
    assert "end_date must be on or after start_date" in error["message"]


def test_leave_type_must_be_known(client_without_db):
    body = {"employee_id": 1, "leave_type": "HOLIDAY", "start_date": "2027-01-10", "end_date": "2027-01-10"}
    assert_error(client_without_db.post("/api/leaves", json=body), 422, "validation_error", field="leave_type")


@pytest.mark.parametrize(
    ("change", "field", "message"),
    [
        ({"expires_on": "2027-01-01"}, "expires_on", "expires_on must be after earned_on"),
        ({"scheduled_for": "2027-03-01"}, "scheduled_for", "on or before expires_on"),
        ({"scheduled_for": "2027-01-01"}, "scheduled_for", "after earned_on"),
        ({"status": "APPROVED"}, "scheduled_for", "needs a scheduled_for date"),
        ({"status": "TAKEN", "scheduled_for": None}, "scheduled_for", "needs a scheduled_for date"),
    ],
)
def test_comp_off_rules(client_without_db, change, field, message):
    body = {
        "employee_id": 1, "earned_on": "2027-01-01", "earned_reason": "Worked New Year's Day",
        "expires_on": "2027-01-31", **change,
    }
    error = assert_error(client_without_db.post("/api/comp-offs", json=body), 422, "validation_error", field=field)
    assert message in error["message"]


def test_comp_off_patch_status_needs_date_when_both_sent(client_without_db):
    body = {"status": "APPROVED", "scheduled_for": None}
    error = assert_error(client_without_db.patch("/api/comp-offs/1", json=body), 422, "validation_error")
    assert "needs a scheduled_for date" in error["message"]


@pytest.mark.parametrize(
    "body",
    [
        {"employee_id": 1, "day_of_week": 7, "rule_type": "FIXED"},
        {"employee_id": 1, "day_of_week": 0, "rule_type": "SOMETIMES"},
    ],
)
def test_weekly_off_rule_validation(client_without_db, body):
    assert_error(client_without_db.post("/api/weekly-off-rules", json=body), 422, "validation_error")


def test_assignment_role_must_be_primary_or_backup(client_without_db):
    body = {"employee_id": 1, "brand_process_id": 1, "assignment_role": "LEAD"}
    assert_error(client_without_db.post("/api/assignments", json=body), 422, "validation_error")


def test_dashboard_as_of_must_be_a_date(client_without_db):
    response = client_without_db.get("/api/dashboard/summary", params={"as_of": "next tuesday"})
    assert_error(response, 422, "validation_error", field="as_of")


def test_unknown_route_uses_the_standard_error_shape(client_without_db):
    assert_error(client_without_db.get("/api/nope"), 404, "not_found")


def test_wrong_method_uses_the_standard_error_shape(client_without_db):
    assert_error(client_without_db.put("/api/employees"), 405, "method_not_allowed")


def test_malformed_json_is_a_validation_error(client_without_db):
    response = client_without_db.post(
        "/api/employees", content=b'{"code": "DS-1"', headers={"content-type": "application/json"}
    )
    assert_error(response, 422, "validation_error")


def test_unexpected_errors_return_a_generic_500(client_without_db):
    # A valid request reaches NoDatabase, which raises an unexpected AssertionError.
    response = client_without_db.post("/api/employees", json=VALID_EMPLOYEE)
    error = assert_error(response, 500, "internal_error")
    assert error["message"] == "An unexpected error occurred."
    assert "Traceback" not in response.text and "AssertionError" not in response.text
