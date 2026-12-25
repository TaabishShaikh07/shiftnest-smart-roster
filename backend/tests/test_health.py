from fastapi.testclient import TestClient

from app import __version__
from app.main import app

client = TestClient(app)


def test_health_returns_ok_with_version():
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "datastraw-roster-api",
        "version": __version__,
    }


def test_routes_are_only_served_under_api_prefix():
    # Guards the routing contract shared with vite.config.ts and vercel.json.
    assert client.get("/health").status_code == 404


def test_openapi_docs_are_under_api_prefix():
    assert client.get("/api/openapi.json").status_code == 200
