"""Request bodies for roster endpoints (responses are documented in backend/README.md)."""

from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import Field

from app.schemas.common import Id, InputModel, Name, Text

ShiftStatus = Literal["W", "WO", "L", "H", "CO"]


class RosterGenerate(InputModel):
    month: date = Field(description="Any date in the month; the first of the month is used.")
    generated_by: Name = "Operations Manager"
    preserve_manual: bool = Field(True, description="Keep manual / locked cells from the latest version.")


class RosterCellEdit(InputModel):
    employee_id: Id
    work_date: date
    status: ShiftStatus
    changed_by: Name = "Operations Manager"
    note: Text | None = None


class RosterIssueUpdate(InputModel):
    status: Literal["OPEN", "ACKNOWLEDGED", "RESOLVED"]
    resolution_note: Text | None = Field(None, description="Required unless status is OPEN.")
    changed_by: Name = "Operations Manager"


class RosterPublish(InputModel):
    published_by: Name = "Operations Manager"
    force: bool = Field(False, description="Publish even with open HARD conflicts (recorded in the audit log).")
