from __future__ import annotations

from datetime import datetime
from typing import ClassVar, Literal

from app.schemas.common import ApiModel, Code, InputModel, Name, PatchModel, Text

Priority = Literal["CRITICAL", "HIGH", "STANDARD"]


class ProcessCreate(InputModel):
    code: Code
    name: Name
    description: Text | None = None
    priority: Priority = "STANDARD"


class ProcessUpdate(PatchModel):
    code: Code | None = None
    name: Name | None = None
    description: Text | None = None
    priority: Priority | None = None

    NULLABLE_FIELDS: ClassVar[frozenset[str]] = frozenset({"description"})


class Process(ApiModel):
    id: int
    code: str
    name: str
    description: str | None
    priority: Priority
    # Number of brands that run this process.
    brand_count: int
    created_at: datetime
