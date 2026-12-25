"""Test fixtures.

Two kinds of tests:

* Unit tests (always run): no database. Validation tests use ``NoDatabase``,
  which fails the test if a request gets as far as the database.
* Integration tests (``@pytest.mark.integration``): run the real API and real
  SQL against a disposable PostgreSQL database named by TEST_DATABASE_URL,
  with the migration and seed from supabase/ already applied. They are
  skipped when TEST_DATABASE_URL is not set. Each test runs inside one
  transaction that is rolled back afterwards, so tests never change the
  seed data or each other.

DATABASE_URL is removed from the environment for every test so that a real
project configured in a developer's shell can never be touched by tests.
"""

from __future__ import annotations

import contextlib
import os
from collections.abc import Callable, Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.auth.deps import CSRF_HEADER, CSRF_VALUE, current_user
from app.auth.passwords import hash_password
from app.auth.sessions import CurrentUser
from app.config import get_settings, parse_database_url
from app.db import Database, get_db
from app.main import app

# Most tests are about data behaviour, not login: they run as this MANAGER by
# replacing only the session lookup (``current_user``). The role checks and the
# CSRF check still run. Real sign-in is tested with ``anon_api`` / ``make_user``.
TEST_MANAGER = CurrentUser(id=0, username="test.manager", display_name="Test Manager", role="MANAGER")
CSRF_HEADERS = {CSRF_HEADER: CSRF_VALUE}


@pytest.fixture(autouse=True)
def _isolated_environment(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("BUSINESS_TIMEZONE", raising=False)
    monkeypatch.delenv("APP_ENV", raising=False)
    monkeypatch.delenv("SESSION_TTL_HOURS", raising=False)
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()
    app.dependency_overrides.clear()


# --------------------------------------------------------------------------- #
# Unit-test helpers
# --------------------------------------------------------------------------- #


class NoDatabase:
    """Stands in for the database where a request must be rejected before using it."""

    def transaction(self, **_: Any) -> Any:
        raise AssertionError("request reached the database; it should have been rejected by validation")

    def close(self) -> None:
        pass


@pytest.fixture
def client_without_db() -> Iterator[TestClient]:
    app.dependency_overrides[get_db] = NoDatabase
    app.dependency_overrides[current_user] = lambda: TEST_MANAGER
    with TestClient(app, raise_server_exceptions=False, headers=CSRF_HEADERS) as client:
        yield client


@pytest.fixture
def client() -> Iterator[TestClient]:
    """The real app with the real get_db (configured through the environment), signed in as TEST_MANAGER."""
    app.dependency_overrides[current_user] = lambda: TEST_MANAGER
    with TestClient(app, raise_server_exceptions=False, headers=CSRF_HEADERS) as client:
        yield client


@pytest.fixture
def anon_client() -> Iterator[TestClient]:
    """The real app with no session and no overrides (sends the CSRF header)."""
    with TestClient(app, raise_server_exceptions=False, headers=CSRF_HEADERS) as client:
        yield client


# --------------------------------------------------------------------------- #
# Integration fixtures
# --------------------------------------------------------------------------- #


class _RollbackTest(Exception):
    pass


@pytest.fixture(scope="session")
def test_database() -> Iterator[Database]:
    url = os.environ.get("TEST_DATABASE_URL", "").strip()
    if not url:
        pytest.skip("TEST_DATABASE_URL is not set (see backend/README.md, 'Running the tests').")
    db = Database(parse_database_url(url))
    # A previous run that crashed mid-transaction can leave some single-session
    # test servers (e.g. PGlite) inside that transaction; start clean.
    with contextlib.suppress(Exception):
        db._get_connection().run("ROLLBACK")
    with db.transaction(readonly=True):
        schema = db.fetch_one("select to_regclass('public.employees') is not null as migrated")
        if not schema or not schema["migrated"]:
            pytest.fail("TEST_DATABASE_URL has no schema: apply supabase/migrations first.")
        row = db.fetch_one("select count(*) as n from public.employees where code = 'DS-1001'")
        if not row or not row["n"]:
            pytest.fail("TEST_DATABASE_URL has no seed data: run supabase/seed.sql first.")
    yield db
    db.close()


@pytest.fixture
def test_transaction(test_database: Database) -> Iterator[Database]:
    """One transaction per test, rolled back afterwards. Requests reuse this
    connection; their own transactions become savepoints inside it."""
    with contextlib.suppress(_RollbackTest):
        with test_database.transaction():
            app.dependency_overrides[get_db] = lambda: test_database
            yield test_database
            raise _RollbackTest


@pytest.fixture
def api(test_transaction: Database) -> Iterator[TestClient]:
    """API client signed in as TEST_MANAGER; every change is rolled back after the test."""
    app.dependency_overrides[current_user] = lambda: TEST_MANAGER
    with TestClient(app, raise_server_exceptions=False, headers=CSRF_HEADERS) as client:
        yield client


@pytest.fixture
def anon_api(test_transaction: Database) -> Iterator[TestClient]:
    """API client with real session handling and no session yet (rolled back after the test)."""
    with TestClient(app, raise_server_exceptions=False, headers=CSRF_HEADERS) as client:
        yield client


TEST_PASSWORD = "correct-horse-battery-staple"


@pytest.fixture
def make_user(test_transaction: Database) -> Callable[..., str]:
    """Create a user in the test transaction: make_user("PLANNER") -> username.

    Hashes use 1,000 PBKDF2 iterations to keep tests fast; real users get the
    600,000 default (tested in test_auth.py).
    """
    counter = iter(range(1, 1000))

    def create(role: str, *, password: str = TEST_PASSWORD, active: bool = True) -> str:
        username = f"t.{role.lower()}{next(counter)}"
        test_transaction.execute(
            "insert into public.app_users (username, display_name, role, password_hash, is_active)"
            " values (:u, :d, :r, :h, :a)",
            {"u": username, "d": f"Test {role.title()}", "r": role,
             "h": hash_password(password, iterations=1_000), "a": active})
        return username

    return create


@pytest.fixture
def sql(test_transaction: Database) -> Callable[..., Any]:
    """Run SQL inside the current test's transaction: sql("select ...", key=value)."""

    def run(statement: str, **params: Any) -> list[dict[str, Any]]:
        return test_transaction.fetch_all(statement, params)

    return run


@pytest.fixture
def ids(sql: Callable[..., Any]) -> Callable[[str, str], int]:
    """Look up a seed record's id by its code: ids("employees", "DS-1001")."""
    tables = {"employees", "pods", "brands", "processes"}

    def lookup(table: str, code: str) -> int:
        assert table in tables
        rows = sql(f"select id from public.{table} where code = :code", code=code)
        assert rows, f"{table} {code} not found in seed data"
        return int(rows[0]["id"])

    return lookup
