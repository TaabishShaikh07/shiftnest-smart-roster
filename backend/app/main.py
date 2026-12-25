"""FastAPI application entrypoint.

Vercel (Services) loads ``app.main:app`` from the ``backend/`` service root.
Locally, run ``uvicorn app.main:app --reload --env-file ../.env`` from inside
``backend/`` (see backend/README.md).

Every route lives under the ``/api`` prefix because Vercel's rewrite keeps the
original request path: a browser request to ``/api/health`` reaches this app
as ``/api/health``. The Vite dev server proxies ``/api`` the same way, so the
frontend and backend share one origin in both environments and no CORS
configuration is needed.

Authentication is NOT implemented yet: every endpoint is open to anyone who
can reach the API. Do not deploy it publicly with real data until it is (see
backend/README.md, "Security").
"""

from fastapi import FastAPI

from app import __version__
from app.errors import register_exception_handlers
from app.routers import availability, dashboard, employees, health, organisation, rosters

API_PREFIX = "/api"


def create_app() -> FastAPI:
    app = FastAPI(
        title="DataStraw Smart Roster API",
        version=__version__,
        docs_url=f"{API_PREFIX}/docs",
        openapi_url=f"{API_PREFIX}/openapi.json",
        redoc_url=None,
    )
    register_exception_handlers(app)
    for router in (
        health.router,
        employees.router,
        organisation.pods,
        organisation.brands,
        organisation.processes,
        organisation.assignments,
        organisation.brand_processes,
        organisation.coverage,
        availability.weekly_offs,
        availability.leaves,
        availability.holidays,
        availability.comp_offs,
        dashboard.router,
        rosters.router,
    ):
        app.include_router(router, prefix=API_PREFIX)
    return app


app = create_app()
