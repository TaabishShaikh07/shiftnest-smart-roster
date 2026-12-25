"""The standard list / get / create / update / delete flow for one resource.

Each operation runs in one transaction. Business rules that need more than
the database constraints hook into ``before_create`` / ``before_update``,
which run inside the same transaction, so a rule check and the write it
guards cannot be separated by another request.
"""

from __future__ import annotations

from typing import Any, ClassVar, Generic, TypeVar

from app.db import Database
from app.errors import NotFound
from app.repositories.base import TableRepository
from app.schemas.common import ApiModel, InputModel, Page, PatchModel

ModelT = TypeVar("ModelT", bound=ApiModel)


class CrudService(Generic[ModelT]):
    resource: ClassVar[str]  # human-readable name used in "not found" messages
    repository_class: ClassVar[type[TableRepository]]
    model: type[ModelT]

    def __init__(self, db: Database) -> None:
        self.db = db
        self.repo = self.repository_class(db)

    # -- reads ------------------------------------------------------------

    def list(self, filters: dict[str, Any], *, limit: int, offset: int) -> Page[ModelT]:
        with self.db.transaction(readonly=True):
            rows, total = self.repo.list(filters, limit=limit, offset=offset)
        return Page[self.model](  # type: ignore[name-defined]
            items=[self.model.model_validate(row) for row in rows], total=total, limit=limit, offset=offset
        )

    def get(self, record_id: int) -> ModelT:
        with self.db.transaction(readonly=True):
            return self._get(record_id)

    def _get(self, record_id: int) -> ModelT:
        row = self.repo.get(record_id)
        if row is None:
            raise NotFound(self.resource, record_id)
        return self.model.model_validate(row)

    # -- writes -----------------------------------------------------------

    def create(self, data: InputModel) -> ModelT:
        with self.db.transaction():
            values = data.model_dump()
            self.before_create(values)
            new_id = self._insert(values)
            return self._get(new_id)

    def update(self, record_id: int, data: PatchModel) -> ModelT:
        with self.db.transaction():
            changes = data.changes()
            self.before_update(record_id, changes)
            if not self._update(record_id, changes):
                raise NotFound(self.resource, record_id)
            return self._get(record_id)

    def delete(self, record_id: int) -> None:
        with self.db.transaction():
            if not self.repo.delete(record_id):
                raise NotFound(self.resource, record_id)

    # -- hooks ------------------------------------------------------------

    def before_create(self, values: dict[str, Any]) -> None:
        """Extra validation inside the create transaction (override as needed)."""

    def before_update(self, record_id: int, changes: dict[str, Any]) -> None:
        """Extra validation inside the update transaction (override as needed)."""

    def _insert(self, values: dict[str, Any]) -> int:
        return self.repo.insert(values)

    def _update(self, record_id: int, changes: dict[str, Any]) -> bool:
        return self.repo.update(record_id, changes)
