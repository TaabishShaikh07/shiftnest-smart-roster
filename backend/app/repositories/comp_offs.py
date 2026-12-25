from __future__ import annotations

from app.repositories.base import TableRepository


class CompOffRepository(TableRepository):
    table = "comp_offs"
    alias = "c"
    columns_sql = """
        c.id, c.employee_id, e.code as employee_code, e.full_name as employee_name,
        c.earned_on, c.earned_reason, c.status, c.scheduled_for, c.expires_on, c.created_at
    """
    from_sql = "public.comp_offs c join public.employees e on e.id = c.employee_id"
    filter_sql = """
        where (cast(:employee_id as bigint) is null or c.employee_id = cast(:employee_id as bigint))
          and (cast(:status as text) is null or c.status = cast(:status as text))
    """
    order_sql = "c.earned_on, e.code, c.id"
    writable_columns = frozenset(
        {"employee_id", "earned_on", "earned_reason", "status", "scheduled_for", "expires_on"}
    )
