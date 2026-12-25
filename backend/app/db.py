"""Database access: one PostgreSQL connection per request.

Design
------
* Driver: pg8000, a pure-Python PostgreSQL driver (no compiled code, so it
  installs anywhere, including Vercel). It uses unnamed prepared statements,
  which work through Supabase's transaction pooler (port 6543).
* One connection per request, opened lazily on the first query and closed when
  the request ends. Pooling is done by Supabase's pooler, which suits
  serverless hosting where each request may run in a fresh process.
* Every query must run inside ``db.transaction()``. A request that fails
  half-way therefore never leaves half its changes behind. Nested
  ``transaction()`` calls become SAVEPOINTs.
* Parameters are always passed separately from SQL text (``:name``
  placeholders), so request values can never alter a statement.

pg8000 sends parameters without a declared type, so PostgreSQL infers each
one from context. Where the context is ambiguous (``:x is null``), queries
cast explicitly: ``cast(:x as bigint)``.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any

import pg8000.exceptions
import pg8000.native

from app.config import DatabaseSettings, get_settings
from app.errors import DatabaseNotConfigured, DatabaseUnavailable, DbError

logger = logging.getLogger("app.db")

APPLICATION_NAME = "datastraw-roster-api"

Row = dict[str, Any]
Params = dict[str, Any]


def _db_error(exc: pg8000.exceptions.DatabaseError, target_table: str | None) -> DbError:
    fields = exc.args[0] if exc.args and isinstance(exc.args[0], dict) else {}
    return DbError(
        sqlstate=str(fields.get("C", "XX000")),
        constraint=fields.get("n"),
        table=fields.get("t"),
        message=str(fields.get("M", exc)),
        target_table=target_table,
    )


class Database:
    def __init__(
        self,
        settings: DatabaseSettings | None,
        *,
        not_configured_reason: str | None = None,
        connect: Callable[..., Any] = pg8000.native.Connection,
    ) -> None:
        self._settings = settings
        self._not_configured_reason = not_configured_reason or "The database is not configured."
        self._connect = connect
        self._connection: Any = None
        self._depth = 0

    # ------------------------------------------------------------------ #
    # Connection
    # ------------------------------------------------------------------ #

    def _get_connection(self) -> Any:
        if self._connection is not None:
            return self._connection
        if self._settings is None:
            raise DatabaseNotConfigured(self._not_configured_reason)
        s = self._settings
        try:
            self._connection = self._connect(
                user=s.user,
                password=s.password,
                host=s.host,
                port=s.port,
                database=s.database,
                ssl_context=s.ssl_context(),
                timeout=s.socket_timeout_s,
                application_name=APPLICATION_NAME,
            )
        except pg8000.exceptions.DatabaseError as exc:
            # e.g. 28P01 wrong password, 3D000 unknown database. Log the code only.
            logger.warning("database login failed: %s", _db_error(exc, None).sqlstate)
            raise DatabaseUnavailable() from exc
        except (pg8000.exceptions.InterfaceError, OSError) as exc:
            logger.warning("database connection failed: %s", type(exc).__name__)
            raise DatabaseUnavailable() from exc
        return self._connection

    def close(self) -> None:
        if self._connection is None:
            return
        try:
            self._connection.close()
        except Exception:  # closing a broken connection must never mask the real error
            logger.debug("ignored error while closing connection", exc_info=True)
        finally:
            self._connection = None
            self._depth = 0

    # ------------------------------------------------------------------ #
    # Transactions
    # ------------------------------------------------------------------ #

    @contextmanager
    def transaction(self, *, readonly: bool = False) -> Iterator[Database]:
        """Run the block in a transaction: commit on success, roll back on error."""
        connection = self._get_connection()
        outermost = self._depth == 0
        savepoint = f"sp_{self._depth}"
        try:
            if outermost:
                mode = "READ ONLY" if readonly else "READ WRITE"
                timeout_ms = int(self._settings.statement_timeout_ms) if self._settings else 15_000
                # No parameters, so pg8000 sends this as one simple query (one round trip).
                connection.run(f"START TRANSACTION {mode}; SET LOCAL statement_timeout = {timeout_ms}")
            else:
                connection.run(f"SAVEPOINT {savepoint}")
        except pg8000.exceptions.DatabaseError as exc:
            raise _db_error(exc, None) from exc
        except (pg8000.exceptions.InterfaceError, OSError) as exc:
            self.close()
            raise DatabaseUnavailable() from exc

        self._depth += 1
        try:
            yield self
        except BaseException:
            self._depth -= 1
            self._rollback(outermost, savepoint)
            raise
        self._depth -= 1
        try:
            connection.run("COMMIT" if outermost else f"RELEASE SAVEPOINT {savepoint}")
        except pg8000.exceptions.DatabaseError as exc:
            self._rollback(outermost, savepoint)
            raise _db_error(exc, None) from exc
        except (pg8000.exceptions.InterfaceError, OSError) as exc:
            self.close()
            raise DatabaseUnavailable() from exc

    def _rollback(self, outermost: bool, savepoint: str) -> None:
        if self._connection is None:
            return
        try:
            if outermost:
                self._connection.run("ROLLBACK")
            else:
                self._connection.run(f"ROLLBACK TO SAVEPOINT {savepoint}")
                self._connection.run(f"RELEASE SAVEPOINT {savepoint}")
        except Exception:
            # The connection is unusable; drop it so nothing reuses it.
            logger.warning("rollback failed; closing connection", exc_info=True)
            self.close()

    # ------------------------------------------------------------------ #
    # Queries
    # ------------------------------------------------------------------ #

    def _run(self, sql: str, params: Params | None, target_table: str | None) -> tuple[list[Row], int]:
        if self._depth == 0:
            raise RuntimeError("Database queries must run inside db.transaction().")
        connection = self._get_connection()
        try:
            rows = connection.run(sql, **(params or {}))
        except pg8000.exceptions.DatabaseError as exc:
            raise _db_error(exc, target_table) from exc
        except (pg8000.exceptions.InterfaceError, OSError) as exc:
            self.close()
            raise DatabaseUnavailable() from exc
        columns = [column["name"] for column in (connection.columns or [])]
        return [dict(zip(columns, row, strict=True)) for row in (rows or [])], connection.row_count

    def fetch_all(self, sql: str, params: Params | None = None, *, target_table: str | None = None) -> list[Row]:
        return self._run(sql, params, target_table)[0]

    def fetch_one(self, sql: str, params: Params | None = None, *, target_table: str | None = None) -> Row | None:
        rows = self._run(sql, params, target_table)[0]
        return rows[0] if rows else None

    def execute(self, sql: str, params: Params | None = None, *, target_table: str | None = None) -> int:
        """Run a statement and return the number of affected rows."""
        return self._run(sql, params, target_table)[1]


def get_db() -> Iterator[Database]:
    """FastAPI dependency: a Database for this request, closed afterwards."""
    settings = get_settings()
    db = Database(settings.database, not_configured_reason=settings.database_error)
    try:
        yield db
    finally:
        db.close()
