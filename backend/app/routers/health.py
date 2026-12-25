"""Health endpoints.

``/health`` reports only that the API process is up; it never touches the
database, so it stays useful when the database is down or not configured.
``/health/db`` actually queries the database and reports 503 if it cannot.
"""

from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

from app import __version__
from app.errors import COMMON_ERROR_RESPONSES
from app.routers.deps import DbDep

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: str
    version: str


class DatabaseHealthResponse(BaseModel):
    status: Literal["ok"]
    database: Literal["reachable"]
    # True when the schema migration has been applied (the employees table exists).
    schema_ready: bool


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok", service="datastraw-roster-api", version=__version__)


@router.get(
    "/health/db",
    response_model=DatabaseHealthResponse,
    responses={503: COMMON_ERROR_RESPONSES[503]},
)
def database_health(db: DbDep) -> DatabaseHealthResponse:
    with db.transaction(readonly=True):
        row = db.fetch_one("select to_regclass('public.employees') is not null as schema_ready")
    return DatabaseHealthResponse(status="ok", database="reachable", schema_ready=bool(row and row["schema_ready"]))
