"""Behaviour when the database is not configured or not reachable."""

import socket

from app.config import get_settings
from tests.helpers import assert_error


def test_without_database_url_data_endpoints_answer_503(client):
    error = assert_error(client.get("/api/employees"), 503, "database_not_configured")
    assert "DATABASE_URL" in error["message"]


def test_without_database_url_liveness_still_works(client):
    assert client.get("/api/health").status_code == 200
    assert_error(client.get("/api/health/db"), 503, "database_not_configured")


def test_invalid_database_url_is_explained_without_the_password(client, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "mysql://user:TopSecret99@host/db")
    get_settings.cache_clear()
    response = client.get("/api/employees")
    error = assert_error(response, 503, "database_not_configured")
    assert "postgresql://" in error["message"]
    assert "TopSecret99" not in response.text


def test_unreachable_database_answers_503(client, monkeypatch):
    # Find a local port with nothing listening on it.
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    monkeypatch.setenv("DATABASE_URL", f"postgresql://u:pw@127.0.0.1:{port}/db?sslmode=disable")
    get_settings.cache_clear()
    response = client.get("/api/employees")
    assert_error(response, 503, "database_unavailable")
    assert "pw@" not in response.text
