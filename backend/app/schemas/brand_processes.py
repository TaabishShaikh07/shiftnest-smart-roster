"""Brand processes (a brand's operating calendar per process) and day-specific coverage requirements."""

from __future__ import annotations

from datetime import date, datetime, time
from typing import Annotated, ClassVar

from pydantic import Field, model_validator

from app.schemas.brands import CalendarType
from app.schemas.common import ApiModel, DayOfWeek, Id, InputModel, Name, PatchModel

MinStaff = Annotated[int, Field(ge=1, le=20)]
RequirementStaff = Annotated[int, Field(ge=0, le=20, description="0 on a date = process closed that day.")]


class BrandProcessCreate(InputModel):
    brand_id: Id
    process_id: Id
    calendar_type: CalendarType
    min_staff: MinStaff = 1
    shift_start: time = time(9, 0)
    shift_end: time = time(18, 0)
    is_active: bool = True

    @model_validator(mode="after")
    def _shift_order(self) -> BrandProcessCreate:
        if self.shift_end <= self.shift_start:
            raise ValueError("shift_end must be after shift_start.")
        return self


class BrandProcessUpdate(PatchModel):
    calendar_type: CalendarType | None = None
    min_staff: MinStaff | None = None
    shift_start: time | None = None
    shift_end: time | None = None
    is_active: bool | None = None


class BrandProcess(ApiModel):
    id: int
    brand_id: int
    brand_code: str
    brand_name: str
    process_id: int
    process_code: str
    process_name: str
    calendar_type: CalendarType
    min_staff: int
    shift_start: time
    shift_end: time
    is_active: bool
    primary_count: int
    backup_count: int
    created_at: datetime


class CoverageRequirementCreate(InputModel):
    brand_process_id: Id
    day_of_week: DayOfWeek | None = None
    specific_date: date | None = None
    min_staff: RequirementStaff
    reason: Name

    @model_validator(mode="after")
    def _one_target(self) -> CoverageRequirementCreate:
        if (self.day_of_week is None) == (self.specific_date is None):
            raise ValueError("Give exactly one of day_of_week or specific_date.")
        return self


class CoverageRequirementUpdate(PatchModel):
    min_staff: RequirementStaff | None = None
    reason: Name | None = None

    NULLABLE_FIELDS: ClassVar[frozenset[str]] = frozenset()


class CoverageRequirement(ApiModel):
    id: int
    brand_process_id: int
    brand_code: str
    process_code: str
    day_of_week: int | None
    specific_date: date | None
    min_staff: int
    reason: str
    created_at: datetime
