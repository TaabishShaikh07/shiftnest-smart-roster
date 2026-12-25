"""Shared SQL helpers for one table.

Each repository describes its table with static SQL fragments; this base
class combines them into the standard list / get / insert / update / delete
statements. Column names in INSERT and UPDATE come only from the
repository's fixed ``writable_columns`` set (never from the request), and all
values are bound parameters.
"""

from __future__ import annotations

from typing import Any, ClassVar

from app.db import Database, Row


def like_pattern(text: str | None) -> str | None:
    """Turn a search term into an ILIKE 'contains' pattern, escaping wildcards."""
    if text is None or not text.strip():
        return None
    escaped = text.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


class TableRepository:
    table: ClassVar[str]  # e.g. "employees" (schema "public")
    alias: ClassVar[str]  # alias of the main table in the SQL below, e.g. "e"
    columns_sql: ClassVar[str]  # select list
    from_sql: ClassVar[str]  # FROM ... JOIN ...
    # WHERE clause for list filters. Every filter parameter is always bound;
    # a NULL value means "no filter", e.g. (cast(:pod_id as bigint) is null or ...).
    filter_sql: ClassVar[str] = "where true"
    order_sql: ClassVar[str]
    writable_columns: ClassVar[frozenset[str]]

    def __init__(self, db: Database) -> None:
        self.db = db

    def list(self, filters: dict[str, Any], *, limit: int, offset: int) -> tuple[list[Row], int]:
        count = self.db.fetch_one(f"select count(*) as total from {self.from_sql} {self.filter_sql}", filters)
        rows = self.db.fetch_all(
            f"select {self.columns_sql} from {self.from_sql} {self.filter_sql} "
            f"order by {self.order_sql} limit :limit offset :offset",
            {**filters, "limit": limit, "offset": offset},
        )
        return rows, int(count["total"]) if count else 0

    def get(self, record_id: int) -> Row | None:
        return self.db.fetch_one(
            f"select {self.columns_sql} from {self.from_sql} where {self.alias}.id = :id", {"id": record_id}
        )

    def lock(self, record_id: int) -> Row | None:
        """Lock the row until the transaction ends (serialises concurrent writers)."""
        return self.db.fetch_one(
            f"select * from public.{self.table} where id = :id for update", {"id": record_id}
        )

    def insert(self, values: dict[str, Any]) -> int:
        columns = self._checked_columns(values)
        row = self.db.fetch_one(
            f"insert into public.{self.table} ({', '.join(columns)}) "
            f"values ({', '.join(':' + c for c in columns)}) returning id",
            values,
            target_table=self.table,
        )
        assert row is not None
        return int(row["id"])

    def update(self, record_id: int, changes: dict[str, Any], *, extra_set_sql: str = "") -> bool:
        """Apply ``changes``; returns False when the record does not exist."""
        columns = self._checked_columns(changes)
        assignments = [f"{c} = :{c}" for c in columns]
        if extra_set_sql:
            assignments.append(extra_set_sql)
        row = self.db.fetch_one(
            f"update public.{self.table} set {', '.join(assignments)} where id = :id returning id",
            {**changes, "id": record_id},
            target_table=self.table,
        )
        return row is not None

    def delete(self, record_id: int) -> bool:
        row = self.db.fetch_one(
            f"delete from public.{self.table} where id = :id returning id",
            {"id": record_id},
            target_table=self.table,
        )
        return row is not None

    def _checked_columns(self, values: dict[str, Any]) -> list[str]:
        unknown = set(values) - self.writable_columns
        if unknown:  # a programming error, never user input: models forbid extra fields
            raise ValueError(f"Not writable on {self.table}: {sorted(unknown)}")
        return sorted(values)
