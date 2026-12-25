from __future__ import annotations

from datetime import date

from app.config import get_settings
from app.db import Database
from app.repositories.dashboard import DashboardRepository
from app.schemas.dashboard import (
    AssignmentCounts,
    BrandCounts,
    CalendarCounts,
    CompOffCounts,
    DashboardSummary,
    EmployeeCounts,
    HolidayCounts,
    HolidayItem,
    LeaveCounts,
    PodSummary,
    ProcessCounts,
    RosterCounts,
    StaffingSetup,
)

UPCOMING_HOLIDAYS = 5


def get_summary(db: Database, as_of: date | None) -> DashboardSummary:
    repo = DashboardRepository(db)
    # One read-only transaction: every number comes from the same snapshot.
    with db.transaction(readonly=True):
        clock = repo.today(get_settings().business_timezone)
        day = as_of or clock["today"]
        c = repo.counts(day)
        pods = repo.pods()
        upcoming = repo.upcoming_holidays(day, UPCOMING_HOLIDAYS)

    pct = c["brands_single_pct"]
    return DashboardSummary(
        as_of=day,
        generated_at=clock["generated_at"],
        employees=EmployeeCounts(
            total=c["employees_total"], active=c["employees_active"],
            notice=c["employees_notice"], inactive=c["employees_inactive"],
        ),
        pods=[PodSummary.model_validate(p) for p in pods],
        brands=BrandCounts(
            total=c["brands_total"], active=c["brands_active"], single_resource=c["brands_single"],
            multi_resource=c["brands_multi"], unstaffed=c["brands_unstaffed"],
            single_resource_pct=float(pct) if pct is not None else None,
        ),
        processes=ProcessCounts(
            processes=c["processes_total"], brand_processes=c["bp_total"], active_brand_processes=c["bp_active"],
            by_calendar=CalendarCounts(
                all_days=c["cal_all_days"], daily_except_holidays=c["cal_daily"],
                mon_sat_except_holidays=c["cal_mon_sat"],
            ),
        ),
        assignments=AssignmentCounts(
            primary=c["assignments_primary"], backup=c["assignments_backup"],
            multi_brand_employees=c["multi_brand_employees"],
        ),
        staffing_setup=StaffingSetup(
            brand_processes_without_primary=c["bp_without_primary"],
            single_primary_without_backup=c["single_primary_without_backup"],
        ),
        leaves=LeaveCounts(
            pending=c["leaves_pending"], approved=c["leaves_approved"], rejected=c["leaves_rejected"],
            cancelled=c["leaves_cancelled"], on_leave_today=c["on_leave_today"],
            approved_starting_next_30_days=c["approved_starting_next_30_days"],
        ),
        holidays=HolidayCounts(
            in_year=c["holidays_in_year"], upcoming=[HolidayItem.model_validate(h) for h in upcoming]
        ),
        comp_offs=CompOffCounts(
            earned=c["comp_earned"], approved=c["comp_approved"], taken=c["comp_taken"],
            expired=c["comp_expired"], cancelled=c["comp_cancelled"],
            earned_expiring_next_30_days=c["comp_expiring"],
        ),
        rosters=RosterCounts(
            draft=c["rosters_draft"], published=c["rosters_published"], archived=c["rosters_archived"]
        ),
    )
