from __future__ import annotations

from app.repositories.base import TableRepository


class HolidayRepository(TableRepository):
    table = "public_holidays"
    alias = "h"
    columns_sql = """
        h.id, h.holiday_date, h.name, extract(dow from h.holiday_date)::int as day_of_week, h.created_at
    """
    from_sql = "public.public_holidays h"
    filter_sql = """
        where (cast(:year as integer) is null or extract(year from h.holiday_date) = cast(:year as integer))
          and (cast(:from_date as date) is null or h.holiday_date >= cast(:from_date as date))
          and (cast(:to_date as date) is null or h.holiday_date <= cast(:to_date as date))
    """
    order_sql = "h.holiday_date"
    writable_columns = frozenset({"holiday_date", "name"})
