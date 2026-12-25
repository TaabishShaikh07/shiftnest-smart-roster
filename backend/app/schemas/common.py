"""Field types and base models shared by every resource.

The constraints mirror the database's CHECK constraints so that bad input is
rejected with a clear message before it reaches PostgreSQL. The database
still enforces every rule itself; these checks are for better messages.
"""

from __future__ import annotations

from typing import Annotated, Any, ClassVar, Generic, TypeVar

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

MAX_BIGINT = 9_223_372_036_854_775_807

# Database ids (bigint identity).
Id = Annotated[int, Field(gt=0, le=MAX_BIGINT, examples=[1])]

# Same pattern as the `code` CHECK constraints in the migration.
Code = Annotated[
    str,
    StringConstraints(strip_whitespace=True, pattern=r"^[A-Z0-9][A-Z0-9_-]{1,31}$"),
    Field(description="2-32 characters: uppercase letters, digits, '_' or '-'.", examples=["DS-1035"]),
]

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]

# Optional free text; empty strings are stored as given (after trimming).
Text = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)]

# Same pattern as employees_email_check.
Email = Annotated[
    str,
    StringConstraints(strip_whitespace=True, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$"),
    Field(examples=["new.person@example.com"]),
]

DayOfWeek = Annotated[int, Field(ge=0, le=6, description="0 = Sunday, 1 = Monday ... 6 = Saturday.")]


class ApiModel(BaseModel):
    """Base for response models."""

    model_config = ConfigDict(from_attributes=True)


class InputModel(BaseModel):
    """Base for request bodies: unknown fields are rejected, catching typos."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class PatchModel(InputModel):
    """Base for partial updates (PATCH).

    Only the fields present in the request are changed. Sending ``null`` is
    allowed only for columns that are nullable in the database.
    """

    NULLABLE_FIELDS: ClassVar[frozenset[str]] = frozenset()

    @model_validator(mode="after")
    def _check_fields(self) -> PatchModel:
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        null_fields = sorted(
            name for name in self.model_fields_set
            if getattr(self, name) is None and name not in self.NULLABLE_FIELDS
        )
        if null_fields:
            raise ValueError(f"These fields cannot be null: {', '.join(null_fields)}.")
        return self

    def changes(self) -> dict[str, Any]:
        return self.model_dump(exclude_unset=True)


T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    """One page of a list. ``total`` counts all matches, not just this page."""

    items: list[T]
    total: int
    limit: int
    offset: int
