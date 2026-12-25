from __future__ import annotations

from datetime import datetime
from typing import ClassVar

from app.schemas.common import ApiModel, Code, Id, InputModel, Name, PatchModel, Text


class PodCreate(InputModel):
    """A new pod has no members yet, so its lead is set afterwards with PATCH."""

    code: Code
    name: Name
    focus_area: Text | None = None


class PodUpdate(PatchModel):
    code: Code | None = None
    name: Name | None = None
    focus_area: Text | None = None
    # Must be an employee who belongs to this pod; null removes the lead.
    lead_employee_id: Id | None = None

    NULLABLE_FIELDS: ClassVar[frozenset[str]] = frozenset({"focus_area", "lead_employee_id"})


class Pod(ApiModel):
    id: int
    code: str
    name: str
    focus_area: str | None
    lead_employee_id: int | None
    lead_code: str | None
    lead_name: str | None
    employee_count: int
    active_employee_count: int
    brand_count: int
    created_at: datetime
