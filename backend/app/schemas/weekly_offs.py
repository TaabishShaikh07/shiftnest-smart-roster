from __future__ import annotations

from datetime import datetime
from typing import Literal

from app.schemas.common import ApiModel, DayOfWeek, Id, InputModel, PatchModel

# FIXED: hard rule (e.g. contractual Sunday off). PREFERRED: soft preference
# the scheduler may move to keep coverage, reporting it as a soft issue.
RuleType = Literal["FIXED", "PREFERRED"]


class WeeklyOffRuleCreate(InputModel):
    employee_id: Id
    day_of_week: DayOfWeek
    rule_type: RuleType


class WeeklyOffRuleUpdate(PatchModel):
    day_of_week: DayOfWeek | None = None
    rule_type: RuleType | None = None


class WeeklyOffRule(ApiModel):
    id: int
    employee_id: int
    employee_code: str
    employee_name: str
    day_of_week: int
    rule_type: RuleType
    created_at: datetime
