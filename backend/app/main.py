"""FastAPI application entrypoint.

Vercel (Services) loads ``app.main:app`` from the ``backend/`` service root.
Locally, run ``uvicorn app.main:app --reload`` from inside ``backend/``.

Every route lives under the ``/api`` prefix because Vercel's rewrite keeps the
original request path: a browser request to ``/api/health`` reaches this app
as ``/api/health``. The Vite dev server proxies ``/api`` the same way, so the
frontend and backend share one origin in both environments and no CORS
configuration is needed.
"""

from fastapi import FastAPI

from app import __version__
from app.routers import health

API_PREFIX = "/api"


def create_app() -> FastAPI:
    app = FastAPI(
        title="DataStraw Smart Roster API",
        version=__version__,
        docs_url=f"{API_PREFIX}/docs",
        openapi_url=f"{API_PREFIX}/openapi.json",
        redoc_url=None,
    )
    app.include_router(health.router, prefix=API_PREFIX)
    return app


app = create_app()
