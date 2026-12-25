from __future__ import annotations

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query

from app.errors import COMMON_ERROR_RESPONSES
from app.routers.deps import DbDep
from app.schemas.dashboard import DashboardSummary
from app.services.dashboard import get_summary

router = APIRouter(prefix="/dashboard", tags=["dashboard"], responses=COMMON_ERROR_RESPONSES)


@router.get("/summary", response_model=DashboardSummary, summary="Dashboard counts and summaries")
def dashboard_summary(
    db: DbDep,
    as_of: Annotated[
        date | None,
        Query(description="Date that 'today' means for date-based counts. Default: today in BUSINESS_TIMEZONE."),
    ] = None,
) -> DashboardSummary:
    """Live counts from the database: headcount, pods, brand staffing models, calendars,
    assignments, assignment gaps, leaves, holidays, comp-offs and rosters."""
    return get_summary(db, as_of)
