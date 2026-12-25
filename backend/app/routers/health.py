"""Liveness endpoint.

Reports only that the API process is up and which version is running.
It deliberately does not claim anything about the database: there is no
database connection until Phase 2, and a health check must never report a
dependency as healthy without actually checking it.
"""

from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

from app import __version__

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: str
    version: str


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok", service="datastraw-roster-api", version=__version__)
