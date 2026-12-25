from __future__ import annotations

from app.db import Row
from app.repositories.base import TableRepository


class BrandRepository(TableRepository):
    table = "brands"
    alias = "b"
    columns_sql = """
        b.id, b.code, b.name, b.pod_id, p.code as pod_code, p.name as pod_name,
        b.category, b.is_active, s.process_count, s.primary_employee_count,
        case
          when s.primary_employee_count = 0 then 'UNSTAFFED'
          when s.primary_employee_count = 1 then 'SINGLE_RESOURCE'
          else 'MULTI_RESOURCE'
        end as staffing_model,
        b.created_at
    """
    # Same "primaries per brand" definition as supabase/tests/02_seed_checks.sql.
    from_sql = """
        public.brands b
        join public.pods p on p.id = b.pod_id
        cross join lateral (
          select count(distinct bp.id) as process_count,
                 count(distinct ea.employee_id) filter (where ea.assignment_role = 'PRIMARY')
                   as primary_employee_count
          from public.brand_processes bp
          left join public.employee_assignments ea on ea.brand_process_id = bp.id
          where bp.brand_id = b.id
        ) s
    """
    filter_sql = """
        where (cast(:pod_id as bigint) is null or b.pod_id = cast(:pod_id as bigint))
          and (cast(:is_active as boolean) is null or b.is_active = cast(:is_active as boolean))
          and (cast(:q as text) is null or b.name ilike cast(:q as text) or b.code ilike cast(:q as text))
    """
    order_sql = "b.code"
    writable_columns = frozenset({"code", "name", "pod_id", "category", "is_active"})

    def list_processes(self, brand_id: int) -> list[Row]:
        return self.db.fetch_all(
            """
            select bp.id, bp.process_id, pr.code as process_code, pr.name as process_name,
                   bp.calendar_type, bp.min_staff, bp.shift_start, bp.shift_end, bp.is_active,
                   count(ea.id) filter (where ea.assignment_role = 'PRIMARY') as primary_count,
                   count(ea.id) filter (where ea.assignment_role = 'BACKUP') as backup_count
            from public.brand_processes bp
            join public.processes pr on pr.id = bp.process_id
            left join public.employee_assignments ea on ea.brand_process_id = bp.id
            where bp.brand_id = :brand_id
            group by bp.id, pr.code, pr.name
            order by pr.code
            """,
            {"brand_id": brand_id},
        )
