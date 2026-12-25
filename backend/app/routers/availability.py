"""Weekly-off rules, leaves, public holidays and comp-offs."""

from __future__ import annotations

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.errors import COMMON_ERROR_RESPONSES
from app.routers.deps import DbDep, IdFilter, PageDep, RecordId
from app.schemas.common import Page
from app.schemas.comp_offs import CompOff, CompOffCreate, CompOffStatus, CompOffUpdate
from app.schemas.holidays import Holiday, HolidayCreate, HolidayUpdate
from app.schemas.leaves import Leave, LeaveCreate, LeaveStatus, LeaveType, LeaveUpdate
from app.schemas.weekly_offs import RuleType, WeeklyOffRule, WeeklyOffRuleCreate, WeeklyOffRuleUpdate
from app.services.resources import CompOffService, HolidayService, LeaveService, WeeklyOffRuleService

NO_CONTENT = status.HTTP_204_NO_CONTENT
CREATED = status.HTTP_201_CREATED

# --------------------------------------------------------------------------- #
# Weekly-off rules
# --------------------------------------------------------------------------- #

weekly_offs = APIRouter(prefix="/weekly-off-rules", tags=["weekly-off rules"], responses=COMMON_ERROR_RESPONSES)


@weekly_offs.get("", response_model=Page[WeeklyOffRule], summary="List weekly-off rules")
def list_weekly_off_rules(
    db: DbDep, page: PageDep, employee_id: IdFilter = None, rule_type: RuleType | None = None
) -> Page[WeeklyOffRule]:
    return WeeklyOffRuleService(db).list(
        {"employee_id": employee_id, "rule_type": rule_type}, limit=page.limit, offset=page.offset
    )


@weekly_offs.post("", response_model=WeeklyOffRule, status_code=CREATED, summary="Add a weekly-off rule")
def create_weekly_off_rule(db: DbDep, body: WeeklyOffRuleCreate) -> WeeklyOffRule:
    """One rule per employee per weekday. FIXED rules cannot exceed the employee's
    contracted weekly offs (422)."""
    return WeeklyOffRuleService(db).create(body)


@weekly_offs.get("/{rule_id}", response_model=WeeklyOffRule, summary="Get one weekly-off rule")
def get_weekly_off_rule(db: DbDep, rule_id: RecordId) -> WeeklyOffRule:
    return WeeklyOffRuleService(db).get(rule_id)


@weekly_offs.patch("/{rule_id}", response_model=WeeklyOffRule, summary="Update a weekly-off rule")
def update_weekly_off_rule(db: DbDep, rule_id: RecordId, body: WeeklyOffRuleUpdate) -> WeeklyOffRule:
    return WeeklyOffRuleService(db).update(rule_id, body)


@weekly_offs.delete("/{rule_id}", status_code=NO_CONTENT, summary="Delete a weekly-off rule")
def delete_weekly_off_rule(db: DbDep, rule_id: RecordId) -> Response:
    WeeklyOffRuleService(db).delete(rule_id)
    return Response(status_code=NO_CONTENT)


# --------------------------------------------------------------------------- #
# Leaves
# --------------------------------------------------------------------------- #

leaves = APIRouter(prefix="/leaves", tags=["leaves"], responses=COMMON_ERROR_RESPONSES)


@leaves.get("", response_model=Page[Leave], summary="List leaves")
def list_leaves(
    db: DbDep,
    page: PageDep,
    employee_id: IdFilter = None,
    status: LeaveStatus | None = None,
    leave_type: LeaveType | None = None,
    from_date: Annotated[date | None, Query(description="Leaves ending on or after this date.")] = None,
    to_date: Annotated[date | None, Query(description="Leaves starting on or before this date.")] = None,
) -> Page[Leave]:
    """Leaves ordered by start date. ``from_date`` + ``to_date`` find leaves overlapping a period."""
    filters = {
        "employee_id": employee_id, "status": status, "leave_type": leave_type,
        "from_date": from_date, "to_date": to_date,
    }
    return LeaveService(db).list(filters, limit=page.limit, offset=page.offset)


@leaves.post("", response_model=Leave, status_code=CREATED, summary="Request or record a leave")
def create_leave(db: DbDep, body: LeaveCreate) -> Leave:
    """Refused (409) if it overlaps another pending or approved leave of the same employee."""
    return LeaveService(db).create(body)


@leaves.get("/{leave_id}", response_model=Leave, summary="Get one leave")
def get_leave(db: DbDep, leave_id: RecordId) -> Leave:
    return LeaveService(db).get(leave_id)


@leaves.patch("/{leave_id}", response_model=Leave, summary="Update or decide a leave")
def update_leave(db: DbDep, leave_id: RecordId, body: LeaveUpdate) -> Leave:
    """Approve / reject / cancel by sending ``{"status": ...}``; ``decided_at`` is set automatically."""
    return LeaveService(db).update(leave_id, body)


@leaves.delete("/{leave_id}", status_code=NO_CONTENT, summary="Delete a leave")
def delete_leave(db: DbDep, leave_id: RecordId) -> Response:
    """Removes the record entirely. To keep history, PATCH the status to CANCELLED instead."""
    LeaveService(db).delete(leave_id)
    return Response(status_code=NO_CONTENT)


# --------------------------------------------------------------------------- #
# Public holidays
# --------------------------------------------------------------------------- #

holidays = APIRouter(prefix="/holidays", tags=["public holidays"], responses=COMMON_ERROR_RESPONSES)


@holidays.get("", response_model=Page[Holiday], summary="List public holidays")
def list_holidays(
    db: DbDep,
    page: PageDep,
    year: Annotated[int | None, Query(ge=2000, le=2100)] = None,
    from_date: date | None = None,
    to_date: date | None = None,
) -> Page[Holiday]:
    filters = {"year": year, "from_date": from_date, "to_date": to_date}
    return HolidayService(db).list(filters, limit=page.limit, offset=page.offset)


@holidays.post("", response_model=Holiday, status_code=CREATED, summary="Add a public holiday")
def create_holiday(db: DbDep, body: HolidayCreate) -> Holiday:
    """One holiday per date (409 for a duplicate date)."""
    return HolidayService(db).create(body)


@holidays.get("/{holiday_id}", response_model=Holiday, summary="Get one public holiday")
def get_holiday(db: DbDep, holiday_id: RecordId) -> Holiday:
    return HolidayService(db).get(holiday_id)


@holidays.patch("/{holiday_id}", response_model=Holiday, summary="Update a public holiday")
def update_holiday(db: DbDep, holiday_id: RecordId, body: HolidayUpdate) -> Holiday:
    return HolidayService(db).update(holiday_id, body)


@holidays.delete("/{holiday_id}", status_code=NO_CONTENT, summary="Delete a public holiday")
def delete_holiday(db: DbDep, holiday_id: RecordId) -> Response:
    HolidayService(db).delete(holiday_id)
    return Response(status_code=NO_CONTENT)


# --------------------------------------------------------------------------- #
# Comp-offs
# --------------------------------------------------------------------------- #

comp_offs = APIRouter(prefix="/comp-offs", tags=["comp-offs"], responses=COMMON_ERROR_RESPONSES)


@comp_offs.get("", response_model=Page[CompOff], summary="List comp-offs")
def list_comp_offs(
    db: DbDep, page: PageDep, employee_id: IdFilter = None, status: CompOffStatus | None = None
) -> Page[CompOff]:
    return CompOffService(db).list(
        {"employee_id": employee_id, "status": status}, limit=page.limit, offset=page.offset
    )


@comp_offs.post("", response_model=CompOff, status_code=CREATED, summary="Record a comp-off")
def create_comp_off(db: DbDep, body: CompOffCreate) -> CompOff:
    """Credit for working a holiday or off day. One per employee per earned date."""
    return CompOffService(db).create(body)


@comp_offs.get("/{comp_off_id}", response_model=CompOff, summary="Get one comp-off")
def get_comp_off(db: DbDep, comp_off_id: RecordId) -> CompOff:
    return CompOffService(db).get(comp_off_id)


@comp_offs.patch("/{comp_off_id}", response_model=CompOff, summary="Update or schedule a comp-off")
def update_comp_off(db: DbDep, comp_off_id: RecordId, body: CompOffUpdate) -> CompOff:
    """Schedule it with ``{"status": "APPROVED", "scheduled_for": "YYYY-MM-DD"}``."""
    return CompOffService(db).update(comp_off_id, body)


@comp_offs.delete("/{comp_off_id}", status_code=NO_CONTENT, summary="Delete a comp-off")
def delete_comp_off(db: DbDep, comp_off_id: RecordId) -> Response:
    CompOffService(db).delete(comp_off_id)
    return Response(status_code=NO_CONTENT)
