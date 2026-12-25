"""PostgreSQL error -> HTTP error mapping (SQLSTATEs and fields as observed
from PostgreSQL 17.5 through pg8000; see backend/README.md)."""

import json

import pytest

from app.errors import DbError, translate_db_error


def db_error(sqlstate, constraint=None, table=None, target=None, message="raw server message"):
    return DbError(sqlstate=sqlstate, constraint=constraint, table=table, message=message, target_table=target)


def test_duplicate_email_is_409_with_field():
    err = translate_db_error(db_error("23505", "employees_email_lower_key", "employees", "employees"))
    assert (err.status_code, err.code, err.field) == (409, "duplicate", "email")


def test_unknown_unique_constraint_still_gives_a_safe_409():
    err = translate_db_error(db_error("23505", "some_future_key"))
    assert (err.status_code, err.code, err.field) == (409, "duplicate", None)


def test_overlapping_leave_is_409_overlap():
    err = translate_db_error(db_error("23P01", "leaves_no_overlap_excl", "leaves", "leaves"))
    assert (err.status_code, err.code, err.field) == (409, "overlap", "start_date")


def test_foreign_key_to_missing_record_is_422():
    # Inserting an employee with a pod that does not exist: the FK lives on the written table.
    err = translate_db_error(db_error("23503", "employees_pod_id_fkey", "employees", "employees"))
    assert (err.status_code, err.code, err.field) == (422, "invalid_reference", "pod_id")


@pytest.mark.parametrize("sqlstate", ["23503", "23001"])
def test_deleting_a_referenced_record_is_409_in_use(sqlstate):
    # PostgreSQL <= 17 reports 23503, PostgreSQL 18+ reports 23001; both name the
    # referencing table (employees), not the written one (pods).
    err = translate_db_error(db_error(sqlstate, "employees_pod_id_fkey", "employees", "pods"))
    assert (err.status_code, err.code) == (409, "in_use")
    assert "employees" in err.message


def test_restrict_violation_is_in_use_even_without_target():
    err = translate_db_error(db_error("23001", "roster_entries_employee_id_fkey", "roster_entries", None))
    assert (err.status_code, err.code) == (409, "in_use")


def test_moving_a_pod_lead_is_409_with_lead_message():
    err = translate_db_error(db_error("23503", "pods_lead_member_fkey", "pods", "employees"))
    assert (err.status_code, err.code) == (409, "in_use")
    assert "pod lead" in err.message


def test_setting_a_non_member_as_lead_is_422():
    err = translate_db_error(db_error("23503", "pods_lead_member_fkey", "pods", "pods"))
    assert (err.status_code, err.code, err.field) == (422, "invalid_reference", "lead_employee_id")


@pytest.mark.parametrize(
    ("sqlstate", "constraint", "field"),
    [("23514", "leaves_date_order_check", "end_date"), ("23514", "unknown_check", None), ("22003", None, None)],
)
def test_check_and_data_errors_are_422(sqlstate, constraint, field):
    err = translate_db_error(db_error(sqlstate, constraint))
    assert (err.status_code, err.code, err.field) == (422, "invalid_input", field)


@pytest.mark.parametrize(
    ("sqlstate", "status", "code"),
    [
        ("40001", 409, "concurrent_update"),
        ("40P01", 409, "concurrent_update"),
        ("57014", 503, "database_timeout"),
        ("08006", 503, "database_unavailable"),
        ("53300", 503, "database_unavailable"),
        ("57P01", 503, "database_unavailable"),
        ("42P01", 503, "database_schema_missing"),
        ("XX000", 500, "internal_error"),
        ("25006", 500, "internal_error"),
    ],
)
def test_other_sqlstates(sqlstate, status, code):
    err = translate_db_error(db_error(sqlstate))
    assert (err.status_code, err.code) == (status, code)


def test_raw_database_message_is_never_in_the_response():
    raw = 'new row violates check constraint. Failing row contains (DS-1, priya@example.com)'
    for state in ("23505", "23503", "23514", "XX000"):
        response = translate_db_error(db_error(state, message=raw)).to_response()
        text = json.loads(response.body)["error"]["message"]
        assert "priya@example.com" not in text and "Failing row" not in text
