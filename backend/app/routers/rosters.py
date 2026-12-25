"""Monthly rosters: generate, read, edit cells, validate, publish, change impact."""

from __future__ import annotations

from datetime import date
from typing import Any

from fastapi import APIRouter, Path, Query

from app.errors import COMMON_ERROR_RESPONSES
from app.routers.deps import DbDep, RecordId
from app.schemas.common import MAX_BIGINT
from app.schemas.rosters import RosterCellEdit, RosterGenerate, RosterIssueUpdate, RosterPublish
from app.services.rosters import RosterService

router = APIRouter(prefix="/rosters", tags=["rosters"], responses=COMMON_ERROR_RESPONSES)


@router.get("", summary="List roster versions")
def list_rosters(db: DbDep, month: date | None = None) -> list[dict[str, Any]]:
    return RosterService(db).list(month)


@router.post("/generate", status_code=201, summary="Generate a new roster version for a month")
def generate_roster(db: DbDep, body: RosterGenerate) -> dict[str, Any]:
    """Runs the scheduling engine and the validator. Manual cells of the latest
    version are kept (and re-validated) unless preserve_manual is false."""
    return RosterService(db).generate(body.month, body.generated_by, preserve_manual=body.preserve_manual)


@router.get("/latest", summary="Latest roster version for a month")
def latest_roster(db: DbDep, month: date) -> dict[str, Any]:
    return RosterService(db).latest(month)


@router.get("/{roster_id}", summary="Get a roster with its grid and issues")
def get_roster(db: DbDep, roster_id: RecordId) -> dict[str, Any]:
    return RosterService(db).get(roster_id)


@router.patch("/{roster_id}/entries", summary="Manually edit one cell (locks it)")
def edit_cell(db: DbDep, roster_id: RecordId, body: RosterCellEdit) -> dict[str, Any]:
    return RosterService(db).edit_cell(roster_id, body.employee_id, body.work_date, body.status,
                                       body.changed_by, body.note)


@router.post("/{roster_id}/validate", summary="Re-run validation")
def validate_roster(db: DbDep, roster_id: RecordId) -> dict[str, Any]:
    return RosterService(db).revalidate(roster_id)


@router.patch("/{roster_id}/issues/{issue_id}", summary="Acknowledge, resolve or reopen an issue")
def update_issue(
    db: DbDep, roster_id: RecordId, body: RosterIssueUpdate, issue_id: int = Path(gt=0, le=MAX_BIGINT)
) -> dict[str, Any]:
    """Acknowledged/resolved issues need a note, are kept on re-validation and
    do not block publishing; the decision is recorded in the change history."""
    return RosterService(db).set_issue_status(roster_id, issue_id, body.status, body.resolution_note,
                                              body.changed_by)


@router.post("/{roster_id}/publish", summary="Publish a draft roster")
def publish_roster(db: DbDep, roster_id: RecordId, body: RosterPublish) -> dict[str, Any]:
    return RosterService(db).publish(roster_id, body.published_by, force=body.force)


@router.get("/{roster_id}/changes", summary="Audit trail of a roster")
def roster_changes(db: DbDep, roster_id: RecordId) -> list[dict[str, Any]]:
    return RosterService(db).changes(roster_id)


@router.get("/{roster_id}/impact", summary="Impact of an employee becoming unavailable, with backup suggestions")
def roster_impact(
    db: DbDep,
    roster_id: RecordId,
    employee_id: int = Query(gt=0, le=MAX_BIGINT),
    start_date: date = Query(),
    end_date: date = Query(),
) -> dict[str, Any]:
    return RosterService(db).impact(roster_id, employee_id, start_date, end_date)
