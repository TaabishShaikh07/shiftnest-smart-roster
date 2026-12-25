"""Services for resources whose rules are fully covered by the base flow,
plus the small additions some of them need."""

from __future__ import annotations

from typing import Any

from app.errors import ApiError, InvalidInput, NotFound
from app.repositories.assignments import AssignmentRepository
from app.repositories.brands import BrandRepository
from app.repositories.comp_offs import CompOffRepository
from app.repositories.employees import EmployeeRepository
from app.repositories.holidays import HolidayRepository
from app.repositories.leaves import LeaveRepository
from app.repositories.pods import PodRepository
from app.repositories.processes import ProcessRepository
from app.repositories.weekly_offs import WeeklyOffRuleRepository
from app.schemas.assignments import Assignment
from app.schemas.brands import Brand, BrandDetail, BrandProcess
from app.schemas.comp_offs import CompOff
from app.schemas.holidays import Holiday
from app.schemas.leaves import Leave
from app.schemas.pods import Pod
from app.schemas.processes import Process
from app.schemas.weekly_offs import WeeklyOffRule
from app.services.base import CrudService


class PodService(CrudService[Pod]):
    resource = "Pod"
    repository_class = PodRepository
    model = Pod


class BrandService(CrudService[Brand]):
    resource = "Brand"
    repository_class = BrandRepository
    model = Brand
    repo: BrandRepository

    def get_detail(self, brand_id: int) -> BrandDetail:
        with self.db.transaction(readonly=True):
            brand = self._get(brand_id)
            processes = self.repo.list_processes(brand_id)
        return BrandDetail(**brand.model_dump(), processes=[BrandProcess.model_validate(p) for p in processes])


class ProcessService(CrudService[Process]):
    resource = "Process"
    repository_class = ProcessRepository
    model = Process


class AssignmentService(CrudService[Assignment]):
    resource = "Assignment"
    repository_class = AssignmentRepository
    model = Assignment


class WeeklyOffRuleService(CrudService[WeeklyOffRule]):
    """Rule: an employee cannot have more FIXED off days than contracted weekly offs."""

    resource = "Weekly-off rule"
    repository_class = WeeklyOffRuleRepository
    model = WeeklyOffRule

    def before_create(self, values: dict[str, Any]) -> None:
        self._check_fixed_limit(values["employee_id"], values["rule_type"], exclude_rule_id=None)

    def before_update(self, record_id: int, changes: dict[str, Any]) -> None:
        current = self.repo.lock(record_id)
        if current is None:
            raise NotFound(self.resource, record_id)
        rule_type = changes.get("rule_type", current["rule_type"])
        self._check_fixed_limit(current["employee_id"], rule_type, exclude_rule_id=record_id)

    def _check_fixed_limit(self, employee_id: int, rule_type: str, exclude_rule_id: int | None) -> None:
        employees = EmployeeRepository(self.db)
        # Lock the employee so two concurrent requests cannot both pass the check.
        employee = employees.lock(employee_id)
        if employee is None:
            raise ApiError(
                422, "invalid_reference", "The selected employee does not exist.", field="employee_id"
            )
        if rule_type != "FIXED":
            return
        repo: WeeklyOffRuleRepository = self.repo  # type: ignore[assignment]
        fixed_after = repo.count_fixed(employee_id, exclude_rule_id=exclude_rule_id) + 1
        allowed = int(employee["weekly_offs_per_week"])
        if fixed_after > allowed:
            raise InvalidInput(
                f"This employee is contracted for {allowed} weekly off(s) and would have "
                f"{fixed_after} FIXED off days. Use PREFERRED or raise weekly_offs_per_week first.",
                field="rule_type",
            )


class LeaveService(CrudService[Leave]):
    """decided_at is set by the server whenever the status is decided."""

    resource = "Leave"
    repository_class = LeaveRepository
    model = Leave
    repo: LeaveRepository

    def _insert(self, values: dict[str, Any]) -> int:
        return self.repo.insert_leave(values)

    def _update(self, record_id: int, changes: dict[str, Any]) -> bool:
        return self.repo.update_leave(record_id, changes)


class HolidayService(CrudService[Holiday]):
    resource = "Public holiday"
    repository_class = HolidayRepository
    model = Holiday


class CompOffService(CrudService[CompOff]):
    resource = "Comp-off"
    repository_class = CompOffRepository
    model = CompOff


# --------------------------------------------------------------------------- #
# Brand processes and coverage requirements
# --------------------------------------------------------------------------- #

from app.repositories.brand_processes import (  # noqa: E402
    BrandProcessRepository,
    CoverageRequirementRepository,
)
from app.schemas.brand_processes import BrandProcess as BrandProcessRecord  # noqa: E402
from app.schemas.brand_processes import CoverageRequirement  # noqa: E402


class BrandProcessService(CrudService[BrandProcessRecord]):
    resource = "Brand process"
    repository_class = BrandProcessRepository
    model = BrandProcessRecord

    def before_update(self, record_id: int, changes: dict[str, Any]) -> None:
        if "shift_start" in changes or "shift_end" in changes:
            row = self.repo.lock(record_id)
            if row is None:
                return
            start = changes.get("shift_start", row["shift_start"])
            end = changes.get("shift_end", row["shift_end"])
            if end <= start:
                raise InvalidInput("shift_end must be after shift_start.", field="shift_end")


class CoverageRequirementService(CrudService[CoverageRequirement]):
    resource = "Coverage requirement"
    repository_class = CoverageRequirementRepository
    model = CoverageRequirement
