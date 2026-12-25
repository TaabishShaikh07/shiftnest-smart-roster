from __future__ import annotations

from datetime import date, datetime
from typing import ClassVar, Literal

from pydantic import ValidationInfo, field_validator

from app.schemas.common import ApiModel, Id, InputModel, PatchModel, Text

# TRAINING and UNAVAILABLE cover non-leave unavailability (see the migration).
LeaveType = Literal["PLANNED", "SICK", "CASUAL", "EMERGENCY", "TRAINING", "UNAVAILABLE"]
LeaveStatus = Literal["PENDING", "APPROVED", "REJECTED", "CANCELLED"]


def _check_order(start_date: date | None, end_date: date | None) -> date | None:
    if start_date and end_date and end_date < start_date:
        raise ValueError("end_date must be on or after start_date.")
    return end_date


class LeaveCreate(InputModel):
    employee_id: Id
    leave_type: LeaveType
    start_date: date
    end_date: date
    # Usually PENDING; a manager recording an already-approved leave may send APPROVED.
    status: LeaveStatus = "PENDING"
    reason: Text | None = None

    @field_validator("end_date")
    @classmethod
    def _end_after_start(cls, end_date: date, info: ValidationInfo) -> date:
        return _check_order(info.data.get("start_date"), end_date)


class LeaveUpdate(PatchModel):
    """Changing ``status`` also sets ``decided_at`` (cleared again for PENDING)."""

    leave_type: LeaveType | None = None
    start_date: date | None = None
    end_date: date | None = None
    status: LeaveStatus | None = None
    reason: Text | None = None

    NULLABLE_FIELDS: ClassVar[frozenset[str]] = frozenset({"reason"})

    @field_validator("end_date")
    @classmethod
    def _end_after_start(cls, end_date: date | None, info: ValidationInfo) -> date | None:
        # When only one date is sent, the database check compares it with the stored one.
        return _check_order(info.data.get("start_date"), end_date)


class Leave(ApiModel):
    id: int
    employee_id: int
    employee_code: str
    employee_name: str
    leave_type: LeaveType
    start_date: date
    end_date: date
    # Calendar days, inclusive of both ends.
    days: int
    status: LeaveStatus
    reason: str | None
    requested_at: datetime
    decided_at: datetime | None
