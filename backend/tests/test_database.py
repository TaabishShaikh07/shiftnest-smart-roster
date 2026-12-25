"""Transaction handling of app.db.Database, using a fake pg8000 connection."""

import pg8000.exceptions
import pytest

from app.config import parse_database_url
from app.db import Database
from app.errors import DatabaseNotConfigured, DatabaseUnavailable, DbError

SETTINGS = parse_database_url("postgresql://u:p@localhost:5432/db?sslmode=disable")


class FakeConnection:
    def __init__(self, fail_on=None, error=None):
        self.statements = []
        self.fail_on = fail_on
        self.error = error
        self.columns = None
        self.row_count = 0
        self.closed = False

    def run(self, sql, **params):
        self.statements.append(sql)
        if self.fail_on and self.fail_on in sql:
            raise self.error
        if sql.startswith("select"):
            self.columns = [{"name": "n"}]
            self.row_count = 1
            return [[1]]
        self.columns = None
        return None

    def close(self):
        self.closed = True


def make_db(connection):
    calls = []

    def connect(**kwargs):
        calls.append(kwargs)
        return connection

    return Database(SETTINGS, connect=connect), calls


def test_no_connection_is_opened_until_a_transaction_starts():
    db, calls = make_db(FakeConnection())
    db.close()
    assert calls == []


def test_connection_uses_settings_and_application_name():
    db, calls = make_db(FakeConnection())
    with db.transaction():
        pass
    assert calls[0]["host"] == "localhost"
    assert calls[0]["ssl_context"] is False
    assert calls[0]["application_name"] == "datastraw-roster-api"


def test_queries_outside_a_transaction_are_refused():
    db, _ = make_db(FakeConnection())
    with pytest.raises(RuntimeError):
        db.fetch_all("select 1")


def test_commits_on_success():
    conn = FakeConnection()
    db, _ = make_db(conn)
    with db.transaction():
        assert db.fetch_one("select 1") == {"n": 1}
    assert conn.statements[0].startswith("START TRANSACTION READ WRITE; SET LOCAL statement_timeout = 15000")
    assert conn.statements[-1] == "COMMIT"


def test_read_only_transaction():
    conn = FakeConnection()
    db, _ = make_db(conn)
    with db.transaction(readonly=True):
        pass
    assert conn.statements[0].startswith("START TRANSACTION READ ONLY")


def test_rolls_back_on_error():
    conn = FakeConnection()
    db, _ = make_db(conn)
    with pytest.raises(ValueError):
        with db.transaction():
            db.execute("update t set x = 1")
            raise ValueError("boom")
    assert conn.statements[-1] == "ROLLBACK"
    assert "COMMIT" not in conn.statements


def test_nested_transactions_use_savepoints():
    conn = FakeConnection()
    db, _ = make_db(conn)
    with db.transaction():
        with pytest.raises(ValueError):
            with db.transaction():
                raise ValueError("inner fails")
        with db.transaction():
            pass
    assert conn.statements[1:] == [
        "SAVEPOINT sp_1",
        "ROLLBACK TO SAVEPOINT sp_1",
        "RELEASE SAVEPOINT sp_1",
        "SAVEPOINT sp_1",
        "RELEASE SAVEPOINT sp_1",
        "COMMIT",
    ]


def test_postgres_errors_become_db_errors_with_target_table():
    error = pg8000.exceptions.DatabaseError(
        {"C": "23505", "M": "duplicate key", "n": "employees_code_key", "t": "employees"}
    )
    db, _ = make_db(FakeConnection(fail_on="insert", error=error))
    with pytest.raises(DbError) as info:
        with db.transaction():
            db.execute("insert into public.employees ...", target_table="employees")
    assert (info.value.sqlstate, info.value.constraint, info.value.target_table) == (
        "23505", "employees_code_key", "employees",
    )


def test_broken_connection_becomes_503_and_is_discarded():
    conn = FakeConnection(fail_on="select", error=pg8000.exceptions.InterfaceError("network error"))
    db, _ = make_db(conn)
    with pytest.raises(DatabaseUnavailable):
        with db.transaction():
            db.fetch_all("select 1")
    assert conn.closed


def test_connection_failure_becomes_503():
    def refuse(**_):
        raise pg8000.exceptions.InterfaceError("Can't create a connection")

    db = Database(SETTINGS, connect=refuse)
    with pytest.raises(DatabaseUnavailable):
        with db.transaction():
            pass


def test_login_failure_becomes_503():
    def bad_password(**_):
        raise pg8000.exceptions.DatabaseError({"C": "28P01", "M": "password authentication failed"})

    db = Database(SETTINGS, connect=bad_password)
    with pytest.raises(DatabaseUnavailable):
        with db.transaction():
            pass


def test_not_configured_reports_the_reason():
    db = Database(None, not_configured_reason="DATABASE_URL is not set on the server.")
    with pytest.raises(DatabaseNotConfigured) as info:
        with db.transaction():
            pass
    assert info.value.status_code == 503
    assert "DATABASE_URL" in info.value.message
