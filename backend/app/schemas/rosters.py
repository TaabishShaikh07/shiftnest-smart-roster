"""Request bodies for roster endpoints (responses are documented in backend/README.md)."""

from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import Field

from app.schemas.common import Id, InputModel, Text

ShiftStatus = Literal["W", "WO", "L", "H", "CO"]


class RosterGenerate(InputModel):
    month: date = Field(description="Any date in the month; the first of the month is used.")
    preserve_manual: bool = Field(True, description="Keep manual / locked cells from the latest version.")
    # Who generated it is taken from the signed-in user, never from the request.


class RosterCellEdit(InputModel):
    employee_id: Id
    work_date: date
    status: ShiftStatus
    note: Text | None = None


class RosterIssueUpdate(InputModel):
    status: Literal["OPEN", "ACKNOWLEDGED", "RESOLVED"]
    resolution_note: Text | None = Field(None, description="Required unless status is OPEN.")


class RosterPublish(InputModel):
    force: bool = Field(False, description="Publish even with open HARD conflicts (recorded in the audit log).")
