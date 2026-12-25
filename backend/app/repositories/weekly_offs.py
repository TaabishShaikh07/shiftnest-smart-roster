from __future__ import annotations

from app.repositories.base import TableRepository


class WeeklyOffRuleRepository(TableRepository):
    table = "weekly_off_rules"
    alias = "w"
    columns_sql = """
        w.id, w.employee_id, e.code as employee_code, e.full_name as employee_name,
        w.day_of_week, w.rule_type, w.created_at
    """
    from_sql = "public.weekly_off_rules w join public.employees e on e.id = w.employee_id"
    filter_sql = """
        where (cast(:employee_id as bigint) is null or w.employee_id = cast(:employee_id as bigint))
          and (cast(:rule_type as text) is null or w.rule_type = cast(:rule_type as text))
    """
    order_sql = "e.code, w.day_of_week"
    writable_columns = frozenset({"employee_id", "day_of_week", "rule_type"})

    def count_fixed(self, employee_id: int, *, exclude_rule_id: int | None = None) -> int:
        row = self.db.fetch_one(
            "select count(*) as n from public.weekly_off_rules where employee_id = :employee_id "
            "and rule_type = 'FIXED' and id is distinct from cast(:exclude_id as bigint)",
            {"employee_id": employee_id, "exclude_id": exclude_rule_id},
        )
        return int(row["n"]) if row else 0
