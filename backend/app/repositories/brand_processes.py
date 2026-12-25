from __future__ import annotations

from app.repositories.base import TableRepository


class BrandProcessRepository(TableRepository):
    table = "brand_processes"
    alias = "bp"
    columns_sql = """
        bp.id, bp.brand_id, b.code as brand_code, b.name as brand_name,
        bp.process_id, pr.code as process_code, pr.name as process_name,
        bp.calendar_type, bp.min_staff, bp.shift_start, bp.shift_end, bp.is_active,
        (select count(*) from public.employee_assignments ea
          where ea.brand_process_id = bp.id and ea.assignment_role = 'PRIMARY')::int as primary_count,
        (select count(*) from public.employee_assignments ea
          where ea.brand_process_id = bp.id and ea.assignment_role = 'BACKUP')::int as backup_count,
        bp.created_at
    """
    from_sql = """
        public.brand_processes bp
        join public.brands b on b.id = bp.brand_id
        join public.processes pr on pr.id = bp.process_id
    """
    filter_sql = """
        where (cast(:brand_id as bigint) is null or bp.brand_id = cast(:brand_id as bigint))
          and (cast(:process_id as bigint) is null or bp.process_id = cast(:process_id as bigint))
          and (cast(:calendar_type as text) is null or bp.calendar_type = cast(:calendar_type as text))
          and (cast(:is_active as boolean) is null or bp.is_active = cast(:is_active as boolean))
    """
    order_sql = "b.code, pr.code"
    writable_columns = frozenset(
        {"brand_id", "process_id", "calendar_type", "min_staff", "shift_start", "shift_end", "is_active"}
    )


class CoverageRequirementRepository(TableRepository):
    table = "coverage_requirements"
    alias = "cr"
    columns_sql = """
        cr.id, cr.brand_process_id, b.code as brand_code, pr.code as process_code,
        cr.day_of_week, cr.specific_date, cr.min_staff, cr.reason, cr.created_at
    """
    from_sql = """
        public.coverage_requirements cr
        join public.brand_processes bp on bp.id = cr.brand_process_id
        join public.brands b on b.id = bp.brand_id
        join public.processes pr on pr.id = bp.process_id
    """
    filter_sql = """
        where (cast(:brand_process_id as bigint) is null
               or cr.brand_process_id = cast(:brand_process_id as bigint))
    """
    order_sql = "b.code, pr.code, cr.specific_date nulls first, cr.day_of_week"
    writable_columns = frozenset({"brand_process_id", "day_of_week", "specific_date", "min_staff", "reason"})
