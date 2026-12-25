"""Authentication and authorization.

Unit tests (no database): password hashing, the role matrix, every protected
route refusing anonymous requests, and the CSRF header check.
Integration tests: real sign-in with session cookies against PostgreSQL.
"""

import re

import pytest

from app.auth.passwords import DEFAULT_ITERATIONS, hash_password, password_problem, verify_password
from app.auth.permissions import Permission, permissions_for
from app.auth.sessions import MAX_FAILED_ATTEMPTS, SESSION_COOKIE
from app.main import app
from tests.conftest import TEST_PASSWORD
from tests.helpers import assert_error

PUBLIC = {("GET", "/api/health"), ("GET", "/api/health/db"), ("POST", "/api/auth/login"), ("POST", "/api/auth/logout")}


# --------------------------------------------------------------------------- #
# Unit tests
# --------------------------------------------------------------------------- #


def test_password_hashing():
    stored = hash_password("a long enough secret", iterations=1_000)
    assert stored.startswith("pbkdf2_sha256$1000$") and "a long enough secret" not in stored
    assert verify_password("a long enough secret", stored)
    assert not verify_password("a long enough secreT", stored)
    assert hash_password("same", iterations=1_000) != hash_password("same", iterations=1_000)  # random salt
    for broken in ("", "plain", "md5$1$x$y", "pbkdf2_sha256$10$AAAA$AAAA", "pbkdf2_sha256$1000$!!$!!"):
        assert not verify_password("x", broken)
    assert not verify_password("x" * 257, stored)  # oversized input is refused before hashing


def test_default_hash_strength_and_password_rules():
    assert DEFAULT_ITERATIONS >= 600_000
    assert hash_password("another long secret").split("$")[1] == str(DEFAULT_ITERATIONS)
    assert password_problem("short", "priya")
    assert password_problem("priya-is-the-best", "priya")
    assert password_problem("a sensible passphrase", "priya") is None


def test_role_matrix():
    assert permissions_for("VIEWER") == {Permission.READ}
    assert permissions_for("PLANNER") == {Permission.READ, Permission.EDIT, Permission.GENERATE, Permission.ACKNOWLEDGE}
    assert permissions_for("MANAGER") == set(Permission)
    assert permissions_for("ADMIN") == frozenset()  # unknown roles get nothing


def _all_routes():
    for path, item in app.openapi()["paths"].items():
        for method in item:
            yield method.upper(), path


def test_every_data_route_requires_a_session(anon_client):
    checked = 0
    for method, path in _all_routes():
        if (method, path) in PUBLIC:
            continue
        url = re.sub(r"\{[^}]+\}", "1", path)
        response = anon_client.request(method, url, json={})
        assert response.status_code == 401, (method, path, response.status_code)
        assert response.json()["error"]["code"] == "not_authenticated"
        checked += 1
    assert checked >= 60  # every CRUD, dashboard and roster route


def test_public_routes_are_only_health_and_auth():
    protected_prefixes = ("/api/health", "/api/auth/")
    for method, path in PUBLIC:
        assert path.startswith(protected_prefixes), (method, path)


def test_me_requires_a_session(anon_client):
    assert_error(anon_client.get("/api/auth/me"), 401, "not_authenticated")
    anon_client.cookies.set(SESSION_COOKIE, "not-a-real-token-but-long-enough", path="/api")
    response = anon_client.get("/api/employees")
    assert response.status_code in (401, 503)  # no database here: the forged token can never authenticate


def test_writes_need_the_csrf_header(client_without_db):
    response = client_without_db.post("/api/holidays", json={}, headers={"X-Requested-With": ""})
    assert_error(response, 403, "csrf_check_failed")
    # Reads do not need it.
    del client_without_db.headers["X-Requested-With"]
    assert client_without_db.get("/api/health").status_code == 200


# --------------------------------------------------------------------------- #
# Integration tests: real sessions
# --------------------------------------------------------------------------- #


def _login(api, username, password=TEST_PASSWORD):
    return api.post("/api/auth/login", json={"username": username, "password": password})


@pytest.mark.integration
def test_login_sets_a_secure_session_cookie(anon_api, make_user, sql):
    user = make_user("VIEWER")
    response = _login(anon_api, user.upper())  # usernames are case-insensitive
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["username"] == user and body["role"] == "VIEWER" and body["permissions"] == ["read"]
    cookie = response.headers["set-cookie"]
    for part in ("HttpOnly", "SameSite=strict", "Path=/api", "Max-Age=28800"):
        assert part.lower() in cookie.lower(), cookie
    assert "secure" not in cookie.lower()  # development; production adds Secure (below)
    token = anon_api.cookies.get(SESSION_COOKIE)
    assert token and len(token) >= 40
    # The database stores only a hash of the token.
    stored = sql("select token_hash from public.user_sessions s join public.app_users u on u.id = s.user_id"
                 " where u.username = :u", u=user)
    assert len(stored) == 1 and stored[0]["token_hash"] != token and len(stored[0]["token_hash"]) == 64
    assert anon_api.get("/api/auth/me").json()["username"] == user
    assert anon_api.get("/api/employees").status_code == 200


@pytest.mark.integration
def test_production_cookie_is_secure(anon_api, make_user, monkeypatch):
    from app.config import get_settings

    monkeypatch.setenv("APP_ENV", "production")
    get_settings.cache_clear()
    response = _login(anon_api, make_user("VIEWER"))
    assert response.status_code == 200
    assert "secure" in response.headers["set-cookie"].lower()


@pytest.mark.integration
def test_invalid_credentials_get_one_generic_answer(anon_api, make_user):
    user = make_user("MANAGER")
    wrong = _login(anon_api, user, "not the password")
    unknown = _login(anon_api, "nobody.here", "whatever password")
    for response in (wrong, unknown):
        assert_error(response, 401, "invalid_credentials")
        assert SESSION_COOKIE not in response.headers.get("set-cookie", "")
    assert wrong.json() == unknown.json()  # no hint whether the account exists
    assert_error(anon_api.get("/api/employees"), 401, "not_authenticated")


@pytest.mark.integration
def test_account_locks_after_repeated_failures(anon_api, make_user, sql):
    user = make_user("PLANNER")
    for _ in range(MAX_FAILED_ATTEMPTS):
        assert_error(_login(anon_api, user, "wrong password!"), 401, "invalid_credentials")
    # Locked: even the right password is refused, with the same message.
    assert_error(_login(anon_api, user), 401, "invalid_credentials")
    assert sql("select locked_until > now() as locked from public.app_users where username = :u", u=user)[0]["locked"]
    sql("update public.app_users set locked_until = now() - interval '1 minute' where username = :u", u=user)
    assert _login(anon_api, user).status_code == 200


@pytest.mark.integration
def test_inactive_users_cannot_sign_in(anon_api, make_user):
    assert_error(_login(anon_api, make_user("MANAGER", active=False)), 401, "invalid_credentials")


@pytest.mark.integration
def test_logout_ends_the_session_on_the_server(anon_api, make_user):
    assert _login(anon_api, make_user("VIEWER")).status_code == 200
    token = anon_api.cookies.get(SESSION_COOKIE)
    response = anon_api.post("/api/auth/logout")
    assert response.status_code == 204 and "max-age=0" in response.headers["set-cookie"].lower()
    # Replaying the old cookie no longer works.
    anon_api.cookies.clear()
    anon_api.cookies.set(SESSION_COOKIE, token, path="/api")
    assert_error(anon_api.get("/api/employees"), 401, "not_authenticated")


@pytest.mark.integration
def test_expired_and_tampered_sessions_are_refused(anon_api, make_user, sql):
    user = make_user("VIEWER")
    assert _login(anon_api, user).status_code == 200
    token = anon_api.cookies.get(SESSION_COOKIE)
    assert anon_api.get("/api/employees").status_code == 200
    anon_api.cookies.clear()  # replace (not add to) the server-set cookie
    anon_api.cookies.set(SESSION_COOKIE, token[:-2] + ("AA" if not token.endswith("AA") else "BB"), path="/api")
    assert_error(anon_api.get("/api/employees"), 401, "not_authenticated")
    anon_api.cookies.clear()
    anon_api.cookies.set(SESSION_COOKIE, token, path="/api")
    assert anon_api.get("/api/employees").status_code == 200  # the real token still works
    sql("update public.user_sessions set created_at = now() - interval '9 hours',"
        " expires_at = now() - interval '1 hour' where user_id = (select id from public.app_users where username = :u)",
        u=user)
    assert_error(anon_api.get("/api/employees"), 401, "not_authenticated")


@pytest.mark.integration
def test_viewer_can_only_read(anon_api, make_user):
    assert _login(anon_api, make_user("VIEWER")).status_code == 200
    assert anon_api.get("/api/brands").status_code == 200
    assert anon_api.get("/api/dashboard/summary").status_code == 200
    assert_error(anon_api.post("/api/holidays", json={"holiday_date": "2027-03-03", "name": "Test Day"}), 403, "forbidden")
    assert_error(anon_api.post("/api/rosters/generate", json={"month": "2027-01-01"}), 403, "forbidden")
    assert_error(anon_api.delete("/api/holidays/1"), 403, "forbidden")


@pytest.mark.integration
def test_planner_generates_edits_and_acknowledges_but_cannot_resolve_or_publish(anon_api, make_user, ids):
    assert _login(anon_api, make_user("PLANNER")).status_code == 200
    created = anon_api.post("/api/holidays", json={"holiday_date": "2027-03-03", "name": "Test Day"})
    assert created.status_code == 201, created.text
    roster = anon_api.post("/api/rosters/generate", json={"month": "2027-01-01"})
    assert roster.status_code == 201, roster.text
    roster = roster.json()
    assert roster["generated_by"] == "Test Planner"  # from the session, not the request
    edited = anon_api.patch(f"/api/rosters/{roster['id']}/entries",
                            json={"employee_id": ids("employees", "DS-1002"), "work_date": "2027-01-12", "status": "W"})
    assert edited.status_code == 200, edited.text
    issue = next(i for i in edited.json()["issues"] if i["issue_code"] == "LEAVE_CONFLICT")
    url = f"/api/rosters/{roster['id']}/issues/{issue['id']}"
    assert_error(anon_api.patch(url, json={"status": "RESOLVED", "resolution_note": "done"}), 403, "forbidden")
    assert anon_api.patch(url, json={"status": "ACKNOWLEDGED", "resolution_note": "Known"}).status_code == 200
    assert_error(anon_api.post(f"/api/rosters/{roster['id']}/publish", json={"force": True}), 403, "forbidden")
    # Clients cannot claim to be someone else.
    assert_error(anon_api.post("/api/rosters/generate", json={"month": "2027-01-01", "generated_by": "CEO"}),
                 422, "validation_error")


@pytest.mark.integration
def test_manager_resolves_and_publishes(anon_api, make_user, ids):
    assert _login(anon_api, make_user("MANAGER")).status_code == 200
    response = anon_api.post("/api/rosters/generate", json={"month": "2027-01-01"})
    assert response.status_code == 201, response.text
    roster = response.json()
    edited = anon_api.patch(f"/api/rosters/{roster['id']}/entries",
                            json={"employee_id": ids("employees", "DS-1002"), "work_date": "2027-01-12", "status": "W"})
    issue = next(i for i in edited.json()["issues"] if i["issue_code"] == "LEAVE_CONFLICT")
    resolved = anon_api.patch(f"/api/rosters/{roster['id']}/issues/{issue['id']}",
                              json={"status": "RESOLVED", "resolution_note": "Client approved"})
    assert resolved.status_code == 200, resolved.text
    published = anon_api.post(f"/api/rosters/{roster['id']}/publish", json={"force": True})
    assert published.status_code == 200 and published.json()["status"] == "PUBLISHED"
    changes = anon_api.get(f"/api/rosters/{roster['id']}/changes").json()
    assert {c["changed_by"] for c in changes} == {"Test Manager"}
