"""Dependencies shared by the routers."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Path, Query

from app.db import Database, get_db
from app.schemas.common import MAX_BIGINT

DbDep = Annotated[Database, Depends(get_db)]

# Path parameter for record ids.
RecordId = Annotated[int, Path(gt=0, le=MAX_BIGINT, description="Database id of the record.")]

# Optional id filter in a query string.
IdFilter = Annotated[int | None, Query(gt=0, le=MAX_BIGINT)]

# Free-text search ("contains", case-insensitive).
SearchQuery = Annotated[str | None, Query(max_length=100, description="Case-insensitive text search.")]


@dataclass(frozen=True)
class Pagination:
    limit: int
    offset: int


def pagination(
    limit: Annotated[int, Query(ge=1, le=500, description="Page size (max 500).")] = 100,
    offset: Annotated[int, Query(ge=0, le=1_000_000, description="Rows to skip.")] = 0,
) -> Pagination:
    return Pagination(limit=limit, offset=offset)


PageDep = Annotated[Pagination, Depends(pagination)]
