from __future__ import annotations

from datetime import datetime
from typing import Annotated, ClassVar, Literal

from pydantic import Field

from app.schemas.common import ApiModel, Code, Email, Id, InputModel, Name, PatchModel

EmployeeStatus = Literal["ACTIVE", "NOTICE", "INACTIVE"]
WeeklyOffs = Annotated[
    int, Field(ge=0, le=3, description="Contracted weekly offs: 1 = six-day week, 2 = five-day week.")
]


class EmployeeCreate(InputModel):
    code: Code
    full_name: Name
    email: Email
    job_title: Name
    pod_id: Id
    status: EmployeeStatus = "ACTIVE"
    weekly_offs_per_week: WeeklyOffs = 1


class EmployeeUpdate(PatchModel):
    code: Code | None = None
    full_name: Name | None = None
    email: Email | None = None
    job_title: Name | None = None
    pod_id: Id | None = None
    status: EmployeeStatus | None = None
    weekly_offs_per_week: WeeklyOffs | None = None

    NULLABLE_FIELDS: ClassVar[frozenset[str]] = frozenset()


class Employee(ApiModel):
    id: int
    code: str
    full_name: str
    email: str
    job_title: str
    pod_id: int
    pod_code: str
    pod_name: str
    is_pod_lead: bool
    status: EmployeeStatus
    weekly_offs_per_week: int
    created_at: datetime


class EmployeeAssignmentSummary(ApiModel):
    id: int
    brand_process_id: int
    brand_id: int
    brand_code: str
    brand_name: str
    process_code: str
    process_name: str
    assignment_role: Literal["PRIMARY", "BACKUP"]


class EmployeeWeeklyOffSummary(ApiModel):
    id: int
    day_of_week: int
    rule_type: Literal["FIXED", "PREFERRED"]


class EmployeeDetail(Employee):
    assignments: list[EmployeeAssignmentSummary]
    weekly_off_rules: list[EmployeeWeeklyOffSummary]
