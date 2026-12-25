from __future__ import annotations

from app.repositories.base import TableRepository


class LeaveRepository(TableRepository):
    table = "leaves"
    alias = "l"
    columns_sql = """
        l.id, l.employee_id, e.code as employee_code, e.full_name as employee_name,
        l.leave_type, l.start_date, l.end_date, (l.end_date - l.start_date + 1) as days,
        l.status, l.reason, l.requested_at, l.decided_at
    """
    from_sql = "public.leaves l join public.employees e on e.id = l.employee_id"
    # from_date/to_date select leaves that overlap the window (either end optional).
    filter_sql = """
        where (cast(:employee_id as bigint) is null or l.employee_id = cast(:employee_id as bigint))
          and (cast(:status as text) is null or l.status = cast(:status as text))
          and (cast(:leave_type as text) is null or l.leave_type = cast(:leave_type as text))
          and (cast(:from_date as date) is null or l.end_date >= cast(:from_date as date))
          and (cast(:to_date as date) is null or l.start_date <= cast(:to_date as date))
    """
    order_sql = "l.start_date, e.code, l.id"
    writable_columns = frozenset({"employee_id", "leave_type", "start_date", "end_date", "status", "reason"})

    # decided_at is maintained by the server, never sent by clients. It must be
    # NULL exactly when the status is PENDING (database check leaves_decision_check).

    def insert_leave(self, values: dict) -> int:
        row = self.db.fetch_one(
            """
            insert into public.leaves (employee_id, leave_type, start_date, end_date, status, reason, decided_at)
            values (:employee_id, :leave_type, :start_date, :end_date, :status, :reason,
                    case when cast(:status as text) = 'PENDING' then null else now() end)
            returning id
            """,
            values,
            target_table=self.table,
        )
        assert row is not None
        return int(row["id"])

    def update_leave(self, record_id: int, changes: dict) -> bool:
        extra = ""
        if "status" in changes:
            # Inside SET, a bare `status` is still the row's OLD value, so: PENDING
            # clears the decision, an unchanged status keeps its original decision
            # time, and any other change records now().
            extra = (
                "decided_at = case when cast(:status as text) = 'PENDING' then null "
                "when status = cast(:status as text) then decided_at else now() end"
            )
        return self.update(record_id, changes, extra_set_sql=extra)
