from __future__ import annotations

from typing import Any

from app.errors import InvalidInput, NotFound
from app.repositories.assignments import AssignmentRepository
from app.repositories.employees import EmployeeRepository
from app.repositories.weekly_offs import WeeklyOffRuleRepository
from app.schemas.employees import (
    Employee,
    EmployeeAssignmentSummary,
    EmployeeDetail,
    EmployeeWeeklyOffSummary,
)
from app.services.base import CrudService

# Every filter of the related lists must be bound (NULL = no filter).
_ALL_ASSIGNMENTS = {"brand_id": None, "process_id": None, "brand_process_id": None, "assignment_role": None}
_MAX_RELATED = 500  # an employee has at most a handful of assignments


class EmployeeService(CrudService[Employee]):
    resource = "Employee"
    repository_class = EmployeeRepository
    model = Employee
    repo: EmployeeRepository

    def get_detail(self, employee_id: int) -> EmployeeDetail:
        with self.db.transaction(readonly=True):
            employee = self._get(employee_id)
            assignments, _ = AssignmentRepository(self.db).list(
                {**_ALL_ASSIGNMENTS, "employee_id": employee_id}, limit=_MAX_RELATED, offset=0
            )
            rules, _ = WeeklyOffRuleRepository(self.db).list(
                {"employee_id": employee_id, "rule_type": None}, limit=7, offset=0
            )
        return EmployeeDetail(
            **employee.model_dump(),
            assignments=[EmployeeAssignmentSummary.model_validate(a) for a in assignments],
            weekly_off_rules=[EmployeeWeeklyOffSummary.model_validate(r) for r in rules],
        )

    def before_update(self, record_id: int, changes: dict[str, Any]) -> None:
        if "weekly_offs_per_week" not in changes:
            return
        # Lock the employee row: weekly-off rule writes lock it too, so the
        # count below cannot change before this transaction commits.
        if self.repo.lock(record_id) is None:
            raise NotFound(self.resource, record_id)
        fixed = WeeklyOffRuleRepository(self.db).count_fixed(record_id)
        if changes["weekly_offs_per_week"] < fixed:
            raise InvalidInput(
                f"This employee has {fixed} FIXED weekly-off rule(s). Remove or change them to "
                "PREFERRED before lowering weekly_offs_per_week.",
                field="weekly_offs_per_week",
            )
