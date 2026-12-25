"""FastAPI application entrypoint.

Vercel (Services) loads ``app.main:app`` from the ``backend/`` service root.
Locally, run ``uvicorn app.main:app --reload --env-file ../.env`` from inside
``backend/`` (see backend/README.md).

Every route lives under the ``/api`` prefix because Vercel's rewrite keeps the
original request path: a browser request to ``/api/health`` reaches this app
as ``/api/health``. The Vite dev server proxies ``/api`` the same way, so the
frontend and backend share one origin in both environments and no CORS
configuration is needed.

Every data route is protected by default: routers are mounted with the
``authorize`` dependency (valid session cookie; READ for reads, EDIT and the
CSRF header for changes). Only health checks and /auth/* are mounted without
it. See backend/README.md, "Security".
"""

from fastapi import Depends, FastAPI

from app import __version__
from app.auth.deps import authorize
from app.config import get_settings
from app.errors import register_exception_handlers
from app.routers import auth, availability, dashboard, employees, health, organisation, rosters

API_PREFIX = "/api"


def create_app() -> FastAPI:
    docs = not get_settings().production  # no public API docs in production
    app = FastAPI(
        title="ShiftNest – Smart Workforce Management API",
        version=__version__,
        docs_url=f"{API_PREFIX}/docs" if docs else None,
        openapi_url=f"{API_PREFIX}/openapi.json" if docs else None,
        redoc_url=None,
    )
    register_exception_handlers(app)
    # Public: liveness checks and sign-in/out.
    app.include_router(health.router, prefix=API_PREFIX)
    app.include_router(auth.router, prefix=API_PREFIX)
    # Everything else requires a session and the right role.
    for router in (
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
        app.include_router(router, prefix=API_PREFIX, dependencies=[Depends(authorize)])
    return app


app = create_app()
