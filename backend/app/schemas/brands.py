from __future__ import annotations

from datetime import datetime, time
from typing import ClassVar, Literal

from app.schemas.common import ApiModel, Code, Id, InputModel, Name, PatchModel, Text

StaffingModel = Literal["SINGLE_RESOURCE", "MULTI_RESOURCE", "UNSTAFFED"]
CalendarType = Literal["ALL_DAYS", "DAILY_EXCEPT_HOLIDAYS", "MON_SAT_EXCEPT_HOLIDAYS"]


class BrandCreate(InputModel):
    code: Code
    name: Name
    pod_id: Id
    category: Text | None = None
    is_active: bool = True


class BrandUpdate(PatchModel):
    code: Code | None = None
    name: Name | None = None
    pod_id: Id | None = None
    category: Text | None = None
    is_active: bool | None = None

    NULLABLE_FIELDS: ClassVar[frozenset[str]] = frozenset({"category"})


class Brand(ApiModel):
    id: int
    code: str
    name: str
    pod_id: int
    pod_code: str
    pod_name: str
    category: str | None
    is_active: bool
    process_count: int
    # Distinct employees with a PRIMARY assignment on any of the brand's processes.
    primary_employee_count: int
    # SINGLE_RESOURCE: one primary person; MULTI_RESOURCE: several; UNSTAFFED: none.
    staffing_model: StaffingModel
    created_at: datetime


class BrandProcess(ApiModel):
    """A process the brand runs, with its own operating calendar (read-only here)."""

    id: int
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


class BrandDetail(Brand):
    processes: list[BrandProcess]
