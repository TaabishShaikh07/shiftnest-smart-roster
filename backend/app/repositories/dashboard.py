"""Aggregate queries for the dashboard. Read-only."""

from __future__ import annotations

from datetime import date

from app.db import Database, Row


class DashboardRepository:
    def __init__(self, db: Database) -> None:
        self.db = db

    def today(self, timezone: str) -> Row:
        # PostgreSQL has its own time-zone database, so this works on every host.
        row = self.db.fetch_one(
            "select (now() at time zone cast(:tz as text))::date as today, now() as generated_at", {"tz": timezone}
        )
        assert row is not None
        return row

    def counts(self, as_of: date) -> Row:
        row = self.db.fetch_one(
            """
            with per_brand as (
              select b.id, b.is_active,
                     count(distinct ea.employee_id) filter (where ea.assignment_role = 'PRIMARY') as primaries
              from public.brands b
              left join public.brand_processes bp on bp.brand_id = b.id
              left join public.employee_assignments ea on ea.brand_process_id = bp.id
              group by b.id
            ),
            per_active_bp as (
              select bp.id,
                     count(*) filter (where ea.assignment_role = 'PRIMARY') as primaries,
                     count(*) filter (where ea.assignment_role = 'BACKUP') as backups
              from public.brand_processes bp
              join public.brands b on b.id = bp.brand_id and b.is_active
              left join public.employee_assignments ea on ea.brand_process_id = bp.id
              where bp.is_active
              group by bp.id
            )
            select
              (select count(*) from public.employees) as employees_total,
              (select count(*) from public.employees where status = 'ACTIVE') as employees_active,
              (select count(*) from public.employees where status = 'NOTICE') as employees_notice,
              (select count(*) from public.employees where status = 'INACTIVE') as employees_inactive,

              (select count(*) from per_brand) as brands_total,
              (select count(*) from per_brand where is_active) as brands_active,
              (select count(*) from per_brand where primaries = 1) as brands_single,
              (select count(*) from per_brand where primaries > 1) as brands_multi,
              (select count(*) from per_brand where primaries = 0) as brands_unstaffed,
              (select round(100.0 * count(*) filter (where primaries = 1) / nullif(count(*), 0), 1)
                 from per_brand) as brands_single_pct,

              (select count(*) from public.processes) as processes_total,
              (select count(*) from public.brand_processes) as bp_total,
              (select count(*) from public.brand_processes where is_active) as bp_active,
              (select count(*) from public.brand_processes where calendar_type = 'ALL_DAYS') as cal_all_days,
              (select count(*) from public.brand_processes where calendar_type = 'DAILY_EXCEPT_HOLIDAYS')
                as cal_daily,
              (select count(*) from public.brand_processes where calendar_type = 'MON_SAT_EXCEPT_HOLIDAYS')
                as cal_mon_sat,

              (select count(*) from public.employee_assignments where assignment_role = 'PRIMARY')
                as assignments_primary,
              (select count(*) from public.employee_assignments where assignment_role = 'BACKUP')
                as assignments_backup,
              (select count(*) from (
                 select ea.employee_id from public.employee_assignments ea
                 join public.brand_processes bp on bp.id = ea.brand_process_id
                 where ea.assignment_role = 'PRIMARY'
                 group by ea.employee_id having count(distinct bp.brand_id) >= 2) s) as multi_brand_employees,

              (select count(*) from per_active_bp where primaries = 0) as bp_without_primary,
              (select count(*) from per_active_bp where primaries = 1 and backups = 0)
                as single_primary_without_backup,

              (select count(*) from public.leaves where status = 'PENDING') as leaves_pending,
              (select count(*) from public.leaves where status = 'APPROVED') as leaves_approved,
              (select count(*) from public.leaves where status = 'REJECTED') as leaves_rejected,
              (select count(*) from public.leaves where status = 'CANCELLED') as leaves_cancelled,
              (select count(distinct employee_id) from public.leaves
                 where status = 'APPROVED' and cast(:as_of as date) between start_date and end_date)
                as on_leave_today,
              (select count(*) from public.leaves
                 where status = 'APPROVED'
                   and start_date > cast(:as_of as date) and start_date <= cast(:as_of as date) + 30)
                as approved_starting_next_30_days,

              (select count(*) from public.public_holidays
                 where extract(year from holiday_date) = extract(year from cast(:as_of as date)))
                as holidays_in_year,

              (select count(*) from public.comp_offs where status = 'EARNED') as comp_earned,
              (select count(*) from public.comp_offs where status = 'APPROVED') as comp_approved,
              (select count(*) from public.comp_offs where status = 'TAKEN') as comp_taken,
              (select count(*) from public.comp_offs where status = 'EXPIRED') as comp_expired,
              (select count(*) from public.comp_offs where status = 'CANCELLED') as comp_cancelled,
              (select count(*) from public.comp_offs
                 where status = 'EARNED'
                   and expires_on >= cast(:as_of as date) and expires_on <= cast(:as_of as date) + 30)
                as comp_expiring,

              (select count(*) from public.rosters where status = 'DRAFT') as rosters_draft,
              (select count(*) from public.rosters where status = 'PUBLISHED') as rosters_published,
              (select count(*) from public.rosters where status = 'ARCHIVED') as rosters_archived
            """,
            {"as_of": as_of},
        )
        assert row is not None
        return row

    def pods(self) -> list[Row]:
        return self.db.fetch_all(
            """
            select p.id, p.code, p.name, p.lead_employee_id, l.full_name as lead_name,
                   (select count(*) from public.employees e where e.pod_id = p.id) as employee_count,
                   (select count(*) from public.employees e where e.pod_id = p.id and e.status = 'ACTIVE')
                     as active_employee_count,
                   (select count(*) from public.brands b where b.pod_id = p.id) as brand_count
            from public.pods p
            left join public.employees l on l.id = p.lead_employee_id
            order by p.code
            """
        )

    def upcoming_holidays(self, as_of: date, limit: int) -> list[Row]:
        return self.db.fetch_all(
            "select holiday_date, name from public.public_holidays "
            "where holiday_date >= cast(:as_of as date) order by holiday_date limit :limit",
            {"as_of": as_of, "limit": limit},
        )
