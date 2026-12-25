"""Dashboard summary. Every number is computed from the database per request."""

from __future__ import annotations

from datetime import date, datetime

from app.schemas.common import ApiModel


class EmployeeCounts(ApiModel):
    total: int
    active: int
    notice: int
    inactive: int


class PodSummary(ApiModel):
    id: int
    code: str
    name: str
    lead_employee_id: int | None
    lead_name: str | None
    employee_count: int
    active_employee_count: int
    brand_count: int


class BrandCounts(ApiModel):
    total: int
    active: int
    single_resource: int
    multi_resource: int
    unstaffed: int
    # single_resource / total, as a percentage with one decimal; null with no brands.
    single_resource_pct: float | None


class CalendarCounts(ApiModel):
    all_days: int
    daily_except_holidays: int
    mon_sat_except_holidays: int


class ProcessCounts(ApiModel):
    processes: int
    brand_processes: int
    active_brand_processes: int
    by_calendar: CalendarCounts


class AssignmentCounts(ApiModel):
    primary: int
    backup: int
    # Employees who are PRIMARY on processes of two or more brands.
    multi_brand_employees: int


class StaffingSetup(ApiModel):
    """Static checks on the assignment data (not roster conflict detection)."""

    # Active processes of active brands with no PRIMARY employee at all.
    brand_processes_without_primary: int
    # Active processes with exactly one PRIMARY and no BACKUP: a single point of failure.
    single_primary_without_backup: int


class LeaveCounts(ApiModel):
    pending: int
    approved: int
    rejected: int
    cancelled: int
    # Distinct employees on approved leave on the as_of date.
    on_leave_today: int
    # Approved leaves starting in the 30 days after as_of.
    approved_starting_next_30_days: int


class HolidayItem(ApiModel):
    holiday_date: date
    name: str


class HolidayCounts(ApiModel):
    in_year: int
    upcoming: list[HolidayItem]


class CompOffCounts(ApiModel):
    earned: int
    approved: int
    taken: int
    expired: int
    cancelled: int
    # EARNED comp-offs whose expiry falls within 30 days of as_of.
    earned_expiring_next_30_days: int


class RosterCounts(ApiModel):
    draft: int
    published: int
    archived: int


class DashboardSummary(ApiModel):
    as_of: date
    generated_at: datetime
    employees: EmployeeCounts
    pods: list[PodSummary]
    brands: BrandCounts
    processes: ProcessCounts
    assignments: AssignmentCounts
    staffing_setup: StaffingSetup
    leaves: LeaveCounts
    holidays: HolidayCounts
    comp_offs: CompOffCounts
    rosters: RosterCounts
