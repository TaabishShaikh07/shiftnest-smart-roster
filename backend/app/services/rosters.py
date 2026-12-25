"""Roster generation, manual edits, validation, publishing and change impact."""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Any

from app.db import Database
from app.errors import ApiError, InvalidInput, NotFound
from app.repositories.rosters import RosterRepository, month_end
from app.scheduling import engine
from app.scheduling.coverage import summarize
from app.scheduling.engine import LEAVE, RosterInput, generate, month_days
from app.scheduling.validator import Issue, validate


class RosterConflict(ApiError):
    def __init__(self, message: str, code: str = "roster_conflict") -> None:
        super().__init__(409, code, message)


def _first_of_month(value: date) -> date:
    return value.replace(day=1)


class RosterService:
    def __init__(self, db: Database) -> None:
        self.db = db
        self.repo = RosterRepository(db)
        # State _revalidate() just loaded, handed once to the _detail() that follows
        # in the same transaction so the response does not load it again.
        self._fresh_state: dict[int, tuple[RosterInput, dict, dict]] = {}

    # -- reads ------------------------------------------------------------

    def list(self, month: date | None) -> list[dict[str, Any]]:
        with self.db.transaction(readonly=True):
            return self.repo.list(_first_of_month(month) if month else None)

    def get(self, roster_id: int) -> dict[str, Any]:
        with self.db.transaction(readonly=True):
            return self._detail(roster_id)

    def latest(self, month: date) -> dict[str, Any]:
        with self.db.transaction(readonly=True):
            row = self.repo.latest(_first_of_month(month))
            if row is None:
                raise NotFound("Roster", f"for {month:%Y-%m}")
            return self._detail(row["id"])

    def _detail(self, roster_id: int) -> dict[str, Any]:
        roster = self.repo.get(roster_id)
        if roster is None:
            raise NotFound("Roster", roster_id)
        days = month_days(roster["month"])
        codes = {r["id"]: (r["code"], r["full_name"]) for r in self.db.fetch_all(
            "select id, code, full_name from public.employees")}
        rows: dict[int, dict[str, Any]] = {}
        entries = self.repo.entries(roster_id)
        for e in entries:
            row = rows.setdefault(e["employee_id"], {
                "employee_id": e["employee_id"], "employee_code": codes[e["employee_id"]][0],
                "employee_name": codes[e["employee_id"]][1], "statuses": ["W"] * len(days), "manual_days": []})
            row["statuses"][e["work_date"].day - 1] = e["status"]
            if e["source"] == "MANUAL" or e["is_locked"]:
                row["manual_days"].append(e["work_date"].day)
        issues = self.repo.issues(roster_id)
        open_issues = [i for i in issues if i["status"] == "OPEN"]
        fresh = self._fresh_state.pop(roster_id, None)
        if fresh is not None:
            data, statuses, coverage = fresh
        else:
            data = self.repo.load_input(roster["month"])
            statuses = {(e["employee_id"], e["work_date"]): e["status"] for e in entries}
            coverage = self._coverage_map(roster_id)
        return {
            **roster,
            "days_in_month": len(days),
            "rows": sorted(rows.values(), key=lambda r: r["employee_code"]),
            "issues": issues,
            # Per active brand process and day: required (current rules), valid primary and backup cover.
            "coverage": summarize(data, statuses, coverage),
            "summary": {
                "open_hard": sum(1 for i in open_issues if i["severity"] == "HARD"),
                "open_soft": sum(1 for i in open_issues if i["severity"] == "SOFT"),
                "manual_cells": sum(len(r["manual_days"]) for r in rows.values()),
                "working_shifts": sum(r["statuses"].count("W") for r in rows.values()),
            },
        }

    # -- generation ---------------------------------------------------------

    def generate(self, month: date, generated_by: str, *, preserve_manual: bool = True) -> dict[str, Any]:
        month = _first_of_month(month)
        with self.db.transaction():
            # Serialise generation per month so two clicks cannot create the same version.
            self.db.fetch_one("select pg_advisory_xact_lock(hashtext('roster-generate'), :k)",
                              {"k": month.year * 100 + month.month})
            previous = self.repo.latest(month)
            data = self.repo.load_input(month)
            preserved = 0
            if previous and preserve_manual:
                for e in self.repo.entries(previous["id"]):
                    if e["is_locked"] or e["source"] == "MANUAL":
                        data.locked[(e["employee_id"], e["work_date"])] = e["status"]
                        preserved += 1
            result = generate(data)
            roster_id = self.repo.create(month, (previous["version"] + 1) if previous else 1,
                                         previous["id"] if previous else None, generated_by)
            self.repo.insert_entries(roster_id, month, [
                (emp, d, status, "MANUAL" if (emp, d) in data.locked else "ENGINE", (emp, d) in data.locked)
                for (emp, d), status in sorted(result.statuses.items())])
            self.repo.replace_coverage(roster_id, [
                (emp, d, bp, backup) for (emp, d), items in sorted(result.coverage.items()) for bp, backup in items])
            self.repo.replace_open_issues(roster_id, validate(data, result.statuses, result.coverage))
            self.repo.record_change(roster_id, "REGENERATED", generated_by,
                                    new={"based_on_roster_id": previous["id"] if previous else None,
                                         "preserved_manual_cells": preserved})
            return self._detail(roster_id)

    # -- edits ------------------------------------------------------------------

    def edit_cell(self, roster_id: int, employee_id: int, work_date: date, status: str,
                  changed_by: str, note: str | None) -> dict[str, Any]:
        if status not in engine.STATUSES:
            raise InvalidInput(f"Unknown status {status}.", field="status")
        with self.db.transaction():
            roster = self.repo.lock(roster_id)
            if roster is None:
                raise NotFound("Roster", roster_id)
            if roster["status"] != "DRAFT":
                raise RosterConflict("Only DRAFT rosters can be edited. Regenerate to start a new draft.")
            if _first_of_month(work_date) != roster["month"]:
                raise InvalidInput("work_date is outside the roster's month.", field="work_date")
            old = self.db.fetch_one(
                "select status from public.roster_entries where roster_id = :r and employee_id = :e and work_date = :d",
                {"r": roster_id, "e": employee_id, "d": work_date})
            if old is None:
                raise NotFound("Roster entry", f"{employee_id} on {work_date}")
            self.repo.update_entry(roster_id, employee_id, work_date, status, note)
            data, statuses, _ = self._state(roster_id, roster["month"])
            self._recover_day(roster_id, data, statuses, work_date)
            self.repo.record_change(roster_id, "CELL_EDIT", changed_by, employee_id=employee_id, work_date=work_date,
                                    old={"status": old["status"]}, new={"status": status}, reason=note)
            self._revalidate(roster_id, roster["month"])
            return self._detail(roster_id)

    def revalidate(self, roster_id: int) -> dict[str, Any]:
        with self.db.transaction():
            roster = self.repo.lock(roster_id)
            if roster is None:
                raise NotFound("Roster", roster_id)
            self._revalidate(roster_id, roster["month"])
            return self._detail(roster_id)

    def publish(self, roster_id: int, published_by: str, *, force: bool = False) -> dict[str, Any]:
        with self.db.transaction():
            roster = self.repo.lock(roster_id)
            if roster is None:
                raise NotFound("Roster", roster_id)
            if roster["status"] != "DRAFT":
                raise RosterConflict(f"Roster is already {roster['status']}.")
            self._revalidate(roster_id, roster["month"])
            hard = [i for i in self.repo.issues(roster_id) if i["status"] == "OPEN" and i["severity"] == "HARD"]
            if hard and not force:
                raise RosterConflict(
                    f"{len(hard)} hard conflict(s) are open. Fix them, or publish with force=true to accept them.",
                    code="hard_conflicts")
            self.repo.publish(roster_id, roster["month"])
            self.repo.record_change(roster_id, "PUBLISHED", published_by,
                                    new={"open_hard_conflicts": len(hard), "forced": bool(hard)})
            return self._detail(roster_id)

    def set_issue_status(self, roster_id: int, issue_id: int, status: str, note: str | None,
                         changed_by: str) -> dict[str, Any]:
        """Acknowledge or resolve an issue (a note is required), or reopen it."""
        note = (note or "").strip() or None
        if status != "OPEN" and note is None:
            raise InvalidInput("A resolution note is required to acknowledge or resolve an issue.",
                               field="resolution_note")
        with self.db.transaction():
            roster = self.repo.lock(roster_id)
            if roster is None:
                raise NotFound("Roster", roster_id)
            if roster["status"] == "ARCHIVED":
                raise RosterConflict("Archived rosters cannot be changed.")
            row = self.repo.set_issue_status(roster_id, issue_id, status, None if status == "OPEN" else note)
            if row is None:
                raise NotFound("Roster issue", issue_id)
            self.repo.record_change(roster_id, "ISSUE_ACKNOWLEDGED", changed_by, employee_id=row["employee_id"],
                                    work_date=row["issue_date"], new={"issue_id": issue_id,
                                    "issue_code": row["issue_code"], "status": status}, reason=note)
            if status == "OPEN":
                self._revalidate(roster_id, roster["month"])  # drop it if it no longer applies
            return self._detail(roster_id)

    def changes(self, roster_id: int) -> list[dict[str, Any]]:
        with self.db.transaction(readonly=True):
            if self.repo.get(roster_id) is None:
                raise NotFound("Roster", roster_id)
            return self.repo.changes(roster_id)

    # -- change impact -------------------------------------------------------

    def impact(self, roster_id: int, employee_id: int, start: date, end: date) -> dict[str, Any]:
        """What breaks if the employee becomes unavailable on start..end, and who can cover."""
        if end < start:
            raise InvalidInput("end_date must be on or after start_date.", field="end_date")
        with self.db.transaction(readonly=True):
            roster = self.repo.get(roster_id)
            if roster is None:
                raise NotFound("Roster", roster_id)
            month = roster["month"]
            start, end = max(start, month), min(end, month_end(month))
            if end < start:
                raise InvalidInput("The dates do not overlap the roster's month.", field="start_date")
            data, statuses, coverage = self._state(roster_id, month)
            days = [start + timedelta(days=i) for i in range((end - start).days + 1)]
            before = {(i.code, i.brand_process_id, i.day) for i in validate(data, statuses, coverage)
                      if i.severity == "HARD" and i.day in days}
            changed = dict(statuses)
            for d in days:
                changed[(employee_id, d)] = LEAVE
            data.leave_days |= {(employee_id, d) for d in days}
            new_cov = self._coverage_with_days(data, changed, coverage, days)
            after = [i for i in validate(data, changed, new_cov) if i.severity == "HARD" and i.day in days]
            new_issues = [i for i in after if (i.code, i.brand_process_id, i.day) not in before
                          and i.code in ("UNCOVERED_DAY", "UNDERSTAFFED")]
            return {
                "roster_id": roster_id, "employee_id": employee_id, "start_date": start, "end_date": end,
                "new_gaps": [{"date": i.day, "code": i.code, "brand_process_id": i.brand_process_id,
                              "message": i.message, **i.details} for i in new_issues],
                "affected_brand_processes": sorted({i.brand_process_id for i in new_issues}),
            }

    # -- helpers -------------------------------------------------------------

    def _state(self, roster_id: int, month: date):
        data = self.repo.load_input(month)
        statuses = {(e["employee_id"], e["work_date"]): e["status"] for e in self.repo.entries(roster_id)}
        return data, statuses, self._coverage_map(roster_id)

    def _coverage_map(self, roster_id: int) -> dict[tuple[int, date], list[tuple[int, bool]]]:
        coverage: dict[tuple[int, date], list[tuple[int, bool]]] = defaultdict(list)
        for c in self.repo.coverage(roster_id):
            coverage[(c["employee_id"], c["work_date"])].append((c["brand_process_id"], c["is_backup_cover"]))
        return dict(coverage)

    @staticmethod
    def _coverage_with_days(data: RosterInput, statuses, coverage, days: list[date]):
        need = engine.required_staff(data)
        primaries: dict[int, list[int]] = defaultdict(list)
        backups: dict[int, list[int]] = defaultdict(list)
        active = {e.id for e in data.employees if e.status != "INACTIVE"}
        codes = {e.id: e.code for e in data.employees}
        for a in sorted(data.assignments, key=lambda a: codes.get(a.employee_id, "")):
            if a.employee_id in active:
                (primaries if a.role == "PRIMARY" else backups)[a.brand_process_id].append(a.employee_id)
        result = {k: v for k, v in coverage.items() if k[1] not in days}
        for d in days:
            for emp, items in engine.assign_day(d, statuses, need, primaries, backups).items():
                result[(emp, d)] = items
        return result

    def _recover_day(self, roster_id: int, data: RosterInput, statuses, day: date) -> None:
        """Recompute which processes each working employee covers on ``day``."""
        coverage = self._coverage_with_days(data, statuses, {}, [day])
        self.repo.replace_coverage(roster_id, [(emp, d, bp, b) for (emp, d), items in coverage.items()
                                               for bp, b in items], day=day)

    def _revalidate(self, roster_id: int, month: date) -> list[Issue]:
        data, statuses, coverage = self._state(roster_id, month)
        issues = validate(data, statuses, coverage)
        self.repo.replace_open_issues(roster_id, issues)
        self._fresh_state[roster_id] = (data, statuses, coverage)
        return issues
