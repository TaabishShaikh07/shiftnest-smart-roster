from __future__ import annotations

from datetime import date, datetime
from typing import ClassVar, Literal

from pydantic import Field, ValidationInfo, field_validator, model_validator

from app.schemas.common import ApiModel, Id, InputModel, Name, PatchModel

# EARNED: credit available. APPROVED: scheduled for a day off. TAKEN: used.
CompOffStatus = Literal["EARNED", "APPROVED", "TAKEN", "EXPIRED", "CANCELLED"]


# Same rules as the comp_offs CHECK constraints, applied to the fields present.
NEEDS_DATE = "An APPROVED or TAKEN comp-off needs a scheduled_for date."


def _check_expiry(expires_on: date | None, info: ValidationInfo) -> date | None:
    earned_on = info.data.get("earned_on")
    if earned_on and expires_on and expires_on <= earned_on:
        raise ValueError("expires_on must be after earned_on.")
    return expires_on


def _check_schedule(scheduled_for: date | None, info: ValidationInfo) -> date | None:
    earned_on, expires_on = info.data.get("earned_on"), info.data.get("expires_on")
    if scheduled_for and earned_on and scheduled_for <= earned_on:
        raise ValueError("scheduled_for must be after earned_on.")
    if scheduled_for and expires_on and scheduled_for > expires_on:
        raise ValueError("scheduled_for must be on or before expires_on.")
    return scheduled_for


class CompOffCreate(InputModel):
    employee_id: Id
    earned_on: date
    earned_reason: Name
    # No expiry policy is defined in the requirements, so the date is required.
    expires_on: date
    status: CompOffStatus = "EARNED"
    # validate_default: the "needs a date" rule must also run when it is omitted.
    scheduled_for: date | None = Field(default=None, validate_default=True)

    validate_expiry = field_validator("expires_on")(_check_expiry)

    @field_validator("scheduled_for")
    @classmethod
    def _schedule(cls, scheduled_for: date | None, info: ValidationInfo) -> date | None:
        if info.data.get("status") in ("APPROVED", "TAKEN") and scheduled_for is None:
            raise ValueError(NEEDS_DATE)
        return _check_schedule(scheduled_for, info)


class CompOffUpdate(PatchModel):
    earned_on: date | None = None
    earned_reason: Name | None = None
    expires_on: date | None = None
    status: CompOffStatus | None = None
    scheduled_for: date | None = None

    NULLABLE_FIELDS: ClassVar[frozenset[str]] = frozenset({"scheduled_for"})

    # These check the fields sent together; rules involving stored values are
    # enforced by the database checks (mapped to 422 responses).
    validate_expiry = field_validator("expires_on")(_check_expiry)
    validate_schedule = field_validator("scheduled_for")(_check_schedule)

    @model_validator(mode="after")
    def _status_needs_date(self) -> CompOffUpdate:
        sent = self.model_fields_set
        if {"status", "scheduled_for"} <= sent and self.status in ("APPROVED", "TAKEN") and self.scheduled_for is None:
            raise ValueError(NEEDS_DATE)
        return self


class CompOff(ApiModel):
    id: int
    employee_id: int
    employee_code: str
    employee_name: str
    earned_on: date
    earned_reason: str
    status: CompOffStatus
    scheduled_for: date | None
    expires_on: date
    created_at: datetime
