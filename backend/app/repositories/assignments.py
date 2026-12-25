from __future__ import annotations

from app.repositories.base import TableRepository


class AssignmentRepository(TableRepository):
    table = "employee_assignments"
    alias = "ea"
    columns_sql = """
        ea.id, ea.employee_id, e.code as employee_code, e.full_name as employee_name,
        ea.brand_process_id, bp.brand_id, b.code as brand_code, b.name as brand_name,
        bp.process_id, pr.code as process_code, pr.name as process_name,
        ea.assignment_role, ea.created_at
    """
    from_sql = """
        public.employee_assignments ea
        join public.employees e on e.id = ea.employee_id
        join public.brand_processes bp on bp.id = ea.brand_process_id
        join public.brands b on b.id = bp.brand_id
        join public.processes pr on pr.id = bp.process_id
    """
    filter_sql = """
        where (cast(:employee_id as bigint) is null or ea.employee_id = cast(:employee_id as bigint))
          and (cast(:brand_id as bigint) is null or bp.brand_id = cast(:brand_id as bigint))
          and (cast(:process_id as bigint) is null or bp.process_id = cast(:process_id as bigint))
          and (cast(:brand_process_id as bigint) is null
               or ea.brand_process_id = cast(:brand_process_id as bigint))
          and (cast(:assignment_role as text) is null or ea.assignment_role = cast(:assignment_role as text))
    """
    order_sql = "b.code, pr.code, ea.assignment_role desc, e.code"
    writable_columns = frozenset({"employee_id", "brand_process_id", "assignment_role"})
