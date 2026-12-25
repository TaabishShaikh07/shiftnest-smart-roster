from __future__ import annotations

from app.repositories.base import TableRepository


class EmployeeRepository(TableRepository):
    table = "employees"
    alias = "e"
    columns_sql = """
        e.id, e.code, e.full_name, e.email, e.job_title, e.pod_id,
        p.code as pod_code, p.name as pod_name,
        coalesce(p.lead_employee_id = e.id, false) as is_pod_lead,
        e.status, e.weekly_offs_per_week, e.created_at
    """
    from_sql = "public.employees e join public.pods p on p.id = e.pod_id"
    filter_sql = """
        where (cast(:pod_id as bigint) is null or e.pod_id = cast(:pod_id as bigint))
          and (cast(:status as text) is null or e.status = cast(:status as text))
          and (cast(:q as text) is null
               or e.full_name ilike cast(:q as text)
               or e.code ilike cast(:q as text)
               or e.email ilike cast(:q as text))
    """
    order_sql = "e.code"
    writable_columns = frozenset(
        {"code", "full_name", "email", "job_title", "pod_id", "status", "weekly_offs_per_week"}
    )
