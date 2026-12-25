from __future__ import annotations

from app.repositories.base import TableRepository


class ProcessRepository(TableRepository):
    table = "processes"
    alias = "pr"
    columns_sql = """
        pr.id, pr.code, pr.name, pr.description, pr.priority,
        (select count(*) from public.brand_processes bp where bp.process_id = pr.id) as brand_count,
        pr.created_at
    """
    from_sql = "public.processes pr"
    filter_sql = "where (cast(:priority as text) is null or pr.priority = cast(:priority as text))"
    order_sql = "pr.code"
    writable_columns = frozenset({"code", "name", "description", "priority"})
