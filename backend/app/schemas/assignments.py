from __future__ import annotations

from datetime import datetime
from typing import Literal

from app.schemas.common import ApiModel, Id, InputModel, PatchModel

AssignmentRole = Literal["PRIMARY", "BACKUP"]


class AssignmentCreate(InputModel):
    """Assign an employee to one process of one brand (ids from GET /api/brands/{id})."""

    employee_id: Id
    brand_process_id: Id
    # PRIMARY: part of their regular roster. BACKUP: trained to cover it.
    assignment_role: AssignmentRole = "PRIMARY"


class AssignmentUpdate(PatchModel):
    """Only the role can change. To move someone, delete and create an assignment."""

    assignment_role: AssignmentRole | None = None


class Assignment(ApiModel):
    id: int
    employee_id: int
    employee_code: str
    employee_name: str
    brand_process_id: int
    brand_id: int
    brand_code: str
    brand_name: str
    process_id: int
    process_code: str
    process_name: str
    assignment_role: AssignmentRole
    created_at: datetime
