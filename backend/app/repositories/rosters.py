"""SQL for rosters: loading scheduling input and storing generated versions."""

from __future__ import annotations

import json
from datetime import date, timedelta

from app.db import Database, Row
from app.scheduling.engine import (
    Assignment,
    BrandProcess,
    Employee,
    Requirement,
    RosterInput,
    WeeklyOffRule,
)
from app.scheduling.validator import Issue


def month_end(month: date) -> date:
    return (month.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)


class RosterRepository:
    def __init__(self, db: Database) -> None:
        self.db = db

    # -- scheduling input -------------------------------------------------

    def load_input(self, month: date) -> RosterInput:
        end = month_end(month)
        p = {"start": month, "end": end}
        employees = [Employee(r["id"], r["code"], r["status"], r["weekly_offs_per_week"])
                     for r in self.db.fetch_all("select id, code, status, weekly_offs_per_week from public.employees")]
        bps = [BrandProcess(r["id"], r["calendar_type"], r["min_staff"], r["is_active"], f"{r['brand']} / {r['process']}")
               for r in self.db.fetch_all(
                   "select bp.id, bp.calendar_type, bp.min_staff, bp.is_active, b.name as brand, pr.code as process"
                   " from public.brand_processes bp join public.brands b on b.id = bp.brand_id"
                   " join public.processes pr on pr.id = bp.process_id where b.is_active")]
        assignments = [Assignment(r["employee_id"], r["brand_process_id"], r["assignment_role"])
                       for r in self.db.fetch_all(
                           "select employee_id, brand_process_id, assignment_role from public.employee_assignments")]
        rules = [WeeklyOffRule(r["employee_id"], r["day_of_week"], r["rule_type"])
                 for r in self.db.fetch_all("select employee_id, day_of_week, rule_type from public.weekly_off_rules")]
        holidays = {r["holiday_date"] for r in self.db.fetch_all(
            "select holiday_date from public.public_holidays where holiday_date between :start and :end", p)}
        leave_days: set[tuple[int, date]] = set()
        for r in self.db.fetch_all(
            "select employee_id, greatest(start_date, cast(:start as date)) as s, least(end_date, cast(:end as date)) as e"
            " from public.leaves where status = 'APPROVED' and start_date <= :end and end_date >= :start", p,
        ):
            d = r["s"]
            while d <= r["e"]:
                leave_days.add((r["employee_id"], d))
                d += timedelta(days=1)
        comp_offs = {(r["employee_id"], r["scheduled_for"]) for r in self.db.fetch_all(
            "select employee_id, scheduled_for from public.comp_offs where status in ('APPROVED', 'TAKEN')"
            " and scheduled_for between :start and :end", p)}
        requirements = [Requirement(r["brand_process_id"], r["min_staff"], r["day_of_week"], r["specific_date"])
                        for r in self.db.fetch_all(
                            "select brand_process_id, min_staff, day_of_week, specific_date"
                            " from public.coverage_requirements where specific_date is null"
                            " or specific_date between :start and :end", p)]
        return RosterInput(month, employees, bps, assignments, rules, holidays, leave_days, comp_offs, requirements)

    # -- rosters ----------------------------------------------------------

    def latest(self, month: date) -> Row | None:
        return self.db.fetch_one(
            "select * from public.rosters where month = :m order by version desc limit 1", {"m": month})

    def get(self, roster_id: int) -> Row | None:
        return self.db.fetch_one("select * from public.rosters where id = :id", {"id": roster_id})

    def lock(self, roster_id: int) -> Row | None:
        return self.db.fetch_one("select * from public.rosters where id = :id for update", {"id": roster_id})

    def list(self, month: date | None) -> list[Row]:
        return self.db.fetch_all(
            "select r.*, (select count(*) from public.roster_issues i where i.roster_id = r.id and i.status = 'OPEN'"
            " and i.severity = 'HARD')::int as open_hard, (select count(*) from public.roster_issues i"
            " where i.roster_id = r.id and i.status = 'OPEN' and i.severity = 'SOFT')::int as open_soft"
            " from public.rosters r where cast(:m as date) is null or r.month = cast(:m as date)"
            " order by r.month desc, r.version desc",
            {"m": month},
        )

    def create(self, month: date, version: int, based_on: int | None, generated_by: str) -> int:
        row = self.db.fetch_one(
            "insert into public.rosters (month, version, based_on_roster_id, generated_by)"
            " values (:m, :v, :b, :g) returning id",
            {"m": month, "v": version, "b": based_on, "g": generated_by}, target_table="rosters")
        assert row is not None
        return int(row["id"])

    def entries(self, roster_id: int) -> list[Row]:
        return self.db.fetch_all(
            "select re.id, re.employee_id, re.work_date, re.status, re.source, re.is_locked, re.note"
            " from public.roster_entries re where re.roster_id = :r order by re.employee_id, re.work_date",
            {"r": roster_id})

    def coverage(self, roster_id: int) -> list[Row]:
        return self.db.fetch_all(
            "select re.employee_id, re.work_date, ra.brand_process_id, ra.is_backup_cover"
            " from public.roster_assignments ra join public.roster_entries re on re.id = ra.roster_entry_id"
            " where re.roster_id = :r", {"r": roster_id})

    def insert_entries(self, roster_id: int, month: date, rows: list[tuple[int, date, str, str, bool]]) -> None:
        if not rows:
            return
        self.db.execute(
            "insert into public.roster_entries (roster_id, roster_month, employee_id, work_date, status, source, is_locked)"
            " select :r, :m, u.e, u.d, u.s, u.src, u.l from unnest(cast(:e as bigint[]), cast(:d as date[]),"
            " cast(:s as text[]), cast(:src as text[]), cast(:l as boolean[])) as u(e, d, s, src, l)",
            {"r": roster_id, "m": month, "e": [r[0] for r in rows], "d": [r[1] for r in rows],
             "s": [r[2] for r in rows], "src": [r[3] for r in rows], "l": [r[4] for r in rows]},
            target_table="roster_entries")

    def replace_coverage(self, roster_id: int, rows: list[tuple[int, date, int, bool]], day: date | None = None) -> None:
        self.db.execute(
            "delete from public.roster_assignments ra using public.roster_entries re where re.id = ra.roster_entry_id"
            " and re.roster_id = :r and (cast(:d as date) is null or re.work_date = cast(:d as date))",
            {"r": roster_id, "d": day})
        if not rows:
            return
        self.db.execute(
            "insert into public.roster_assignments (roster_entry_id, brand_process_id, is_backup_cover)"
            " select re.id, u.bp, u.b from unnest(cast(:e as bigint[]), cast(:d as date[]), cast(:bp as bigint[]),"
            " cast(:b as boolean[])) as u(e, d, bp, b) join public.roster_entries re"
            " on re.roster_id = :r and re.employee_id = u.e and re.work_date = u.d",
            {"r": roster_id, "e": [x[0] for x in rows], "d": [x[1] for x in rows],
             "bp": [x[2] for x in rows], "b": [x[3] for x in rows]},
            target_table="roster_assignments")

    def replace_open_issues(self, roster_id: int, issues: list[Issue]) -> None:
        """Re-validation replaces OPEN issues; acknowledged/resolved ones keep their human notes."""
        self.db.execute("delete from public.roster_issues where roster_id = :r and status = 'OPEN'", {"r": roster_id})
        # An issue a person already acknowledged or resolved is not raised again.
        handled = {(r["issue_code"], r["issue_date"], r["brand_process_id"], r["employee_id"]) for r in self.db.fetch_all(
            "select issue_code, issue_date, brand_process_id, employee_id from public.roster_issues"
            " where roster_id = :r and status <> 'OPEN'", {"r": roster_id})}
        issues = [i for i in issues if (i.code, i.day, i.brand_process_id, i.employee_id) not in handled]
        if not issues:
            return
        self.db.execute(
            "insert into public.roster_issues (roster_id, issue_date, severity, issue_code, brand_process_id,"
            " employee_id, message, details) select :r, u.d, u.sev, u.code, u.bp, u.emp, u.msg, cast(u.det as jsonb)"
            " from unnest(cast(:d as date[]), cast(:sev as text[]), cast(:code as text[]), cast(:bp as bigint[]),"
            " cast(:emp as bigint[]), cast(:msg as text[]), cast(:det as text[])) as u(d, sev, code, bp, emp, msg, det)",
            {"r": roster_id, "d": [i.day for i in issues], "sev": [i.severity for i in issues],
             "code": [i.code for i in issues], "bp": [i.brand_process_id for i in issues],
             "emp": [i.employee_id for i in issues], "msg": [i.message for i in issues],
             "det": [json.dumps(i.details) for i in issues]},
            target_table="roster_issues")

    def issues(self, roster_id: int) -> list[Row]:
        return self.db.fetch_all(
            "select i.id, i.issue_date, i.severity, i.issue_code, i.brand_process_id, i.employee_id, e.code as employee_code,"
            " b.name as brand_name, pr.code as process_code, i.message, i.details, i.status, i.resolution_note"
            " from public.roster_issues i left join public.employees e on e.id = i.employee_id"
            " left join public.brand_processes bp on bp.id = i.brand_process_id"
            " left join public.brands b on b.id = bp.brand_id left join public.processes pr on pr.id = bp.process_id"
            " where i.roster_id = :r order by i.severity, i.issue_date, i.id", {"r": roster_id})

    def update_entry(self, roster_id: int, employee_id: int, work_date: date, status: str, note: str | None) -> Row | None:
        return self.db.fetch_one(
            "update public.roster_entries set status = :s, source = 'MANUAL', is_locked = true,"
            " note = coalesce(:n, note) where roster_id = :r and employee_id = :e and work_date = :d returning id",
            {"s": status, "n": note, "r": roster_id, "e": employee_id, "d": work_date}, target_table="roster_entries")

    def record_change(self, roster_id: int, change_type: str, by: str, *, employee_id: int | None = None,
                      work_date: date | None = None, old: object = None, new: object = None,
                      reason: str | None = None) -> None:
        self.db.execute(
            "insert into public.roster_changes (roster_id, changed_by, change_type, employee_id, work_date,"
            " old_value, new_value, reason) values (:r, :by, :t, :e, :d, cast(:o as jsonb), cast(:n as jsonb), :why)",
            {"r": roster_id, "by": by, "t": change_type, "e": employee_id, "d": work_date,
             "o": None if old is None else json.dumps(old), "n": None if new is None else json.dumps(new),
             "why": reason}, target_table="roster_changes")

    def changes(self, roster_id: int) -> list[Row]:
        return self.db.fetch_all(
            "select id, changed_at, changed_by, change_type, employee_id, work_date, old_value, new_value, reason"
            " from public.roster_changes where roster_id = :r order by changed_at desc, id desc", {"r": roster_id})

    def set_issue_status(self, roster_id: int, issue_id: int, status: str, note: str | None) -> Row | None:
        return self.db.fetch_one(
            "update public.roster_issues set status = :s, resolution_note = :n where id = :i and roster_id = :r"
            " returning id, issue_code, issue_date, employee_id",
            {"s": status, "n": note, "i": issue_id, "r": roster_id}, target_table="roster_issues")

    def publish(self, roster_id: int, month: date) -> None:
        self.db.execute("update public.rosters set status = 'ARCHIVED' where month = :m and status = 'PUBLISHED'",
                        {"m": month}, target_table="rosters")
        self.db.execute("update public.rosters set status = 'PUBLISHED', published_at = now() where id = :id",
                        {"id": roster_id}, target_table="rosters")
