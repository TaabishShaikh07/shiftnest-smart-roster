from __future__ import annotations

from app.repositories.base import TableRepository


class PodRepository(TableRepository):
    table = "pods"
    alias = "p"
    columns_sql = """
        p.id, p.code, p.name, p.focus_area, p.lead_employee_id,
        l.code as lead_code, l.full_name as lead_name,
        (select count(*) from public.employees e where e.pod_id = p.id) as employee_count,
        (select count(*) from public.employees e where e.pod_id = p.id and e.status = 'ACTIVE')
            as active_employee_count,
        (select count(*) from public.brands b where b.pod_id = p.id) as brand_count,
        p.created_at
    """
    from_sql = "public.pods p left join public.employees l on l.id = p.lead_employee_id"
    order_sql = "p.code"
    writable_columns = frozenset({"code", "name", "focus_area", "lead_employee_id"})
