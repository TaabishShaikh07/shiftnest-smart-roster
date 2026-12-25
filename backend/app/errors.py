"""Errors and their HTTP responses.

Every error the API returns has the same JSON shape::

    {"error": {"code": "duplicate", "message": "An employee with this email already exists.",
               "field": "email", "details": null}}

``code`` is a stable machine-readable value for the frontend to branch on;
``message`` is written for a person. Raw database messages are never returned:
PostgreSQL error details can echo entire rows (names, emails), so they are
only logged on the server.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("app.errors")


# --------------------------------------------------------------------------- #
# Response models (also documented in OpenAPI)
# --------------------------------------------------------------------------- #


class ErrorDetail(BaseModel):
    field: str | None = None
    message: str


class ErrorBody(BaseModel):
    code: str
    message: str
    field: str | None = None
    details: list[ErrorDetail] | None = None


class ErrorResponse(BaseModel):
    error: ErrorBody


# Attach to routers so every endpoint documents its possible errors.
COMMON_ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    401: {"model": ErrorResponse, "description": "Not signed in, or the session expired"},
    403: {"model": ErrorResponse, "description": "Signed in, but the role does not allow this action"},
    404: {"model": ErrorResponse, "description": "Record not found"},
    409: {"model": ErrorResponse, "description": "Duplicate, overlapping or still-in-use record"},
    422: {"model": ErrorResponse, "description": "Invalid input or reference to a missing record"},
    503: {"model": ErrorResponse, "description": "Database not configured or unavailable"},
}


# --------------------------------------------------------------------------- #
# Application errors
# --------------------------------------------------------------------------- #


class ApiError(Exception):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        *,
        field: str | None = None,
        details: list[ErrorDetail] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.field = field
        self.details = details

    def to_response(self) -> JSONResponse:
        body = ErrorResponse(
            error=ErrorBody(code=self.code, message=self.message, field=self.field, details=self.details)
        )
        return JSONResponse(status_code=self.status_code, content=body.model_dump(mode="json"))


class NotFound(ApiError):
    def __init__(self, resource: str, record_id: int) -> None:
        super().__init__(404, "not_found", f"{resource} {record_id} was not found.")


class InvalidInput(ApiError):
    def __init__(self, message: str, *, field: str | None = None) -> None:
        super().__init__(422, "invalid_input", message, field=field)


class NotAuthenticated(ApiError):
    def __init__(self, message: str = "Sign in to continue.") -> None:
        super().__init__(401, "not_authenticated", message)


class Forbidden(ApiError):
    def __init__(self, message: str = "Your role does not allow this action.") -> None:
        super().__init__(403, "forbidden", message)


class DatabaseNotConfigured(ApiError):
    def __init__(self, reason: str) -> None:
        super().__init__(503, "database_not_configured", reason)


class DatabaseUnavailable(ApiError):
    def __init__(self, message: str = "The database is unavailable. Try again shortly.") -> None:
        super().__init__(503, "database_unavailable", message)


# --------------------------------------------------------------------------- #
# Database errors -> API errors
# --------------------------------------------------------------------------- #


@dataclass
class DbError(Exception):
    """A PostgreSQL error, reduced to the fields needed to explain it."""

    sqlstate: str
    constraint: str | None
    table: str | None  # for FK errors: always the *referencing* table
    message: str  # server log only, never returned to clients
    # Table the failing statement wrote to (set by the repository layer).
    target_table: str | None = None

    def __str__(self) -> str:
        return f"{self.sqlstate} {self.message}"


# Unique and exclusion constraints: (field, message).
_DUPLICATE_MESSAGES: dict[str, tuple[str, str]] = {
    "pods_code_key": ("code", "A pod with this code already exists."),
    "pods_name_key": ("name", "A pod with this name already exists."),
    "employees_code_key": ("code", "An employee with this code already exists."),
    "employees_email_lower_key": ("email", "An employee with this email already exists."),
    "brands_code_key": ("code", "A brand with this code already exists."),
    "brands_name_key": ("name", "A brand with this name already exists."),
    "processes_code_key": ("code", "A process with this code already exists."),
    "processes_name_key": ("name", "A process with this name already exists."),
    "employee_assignments_employee_bp_key": (
        "brand_process_id",
        "This employee is already assigned to this brand process. Change that assignment's role instead.",
    ),
    "weekly_off_rules_employee_day_key": (
        "day_of_week",
        "This employee already has a weekly-off rule for this day.",
    ),
    "public_holidays_holiday_date_key": ("holiday_date", "A public holiday already exists on this date."),
    "comp_offs_employee_earned_key": ("earned_on", "This employee already has a comp-off earned on this date."),
    "comp_offs_employee_scheduled_key": (
        "scheduled_for",
        "This employee already has an approved or taken comp-off on this date.",
    ),
    "leaves_no_overlap_excl": (
        "start_date",
        "This employee already has a pending or approved leave that overlaps these dates.",
    ),
}

# Foreign keys: (field on the referencing side, message when the referenced
# record is missing, message when a referenced record cannot be removed).
_FOREIGN_KEY_MESSAGES: dict[str, tuple[str, str, str]] = {
    "employees_pod_id_fkey": (
        "pod_id",
        "The selected pod does not exist.",
        "This pod still has employees. Move them to another pod first.",
    ),
    "brands_pod_id_fkey": (
        "pod_id",
        "The selected pod does not exist.",
        "This pod still owns brands. Move them to another pod first.",
    ),
    "pods_lead_member_fkey": (
        "lead_employee_id",
        "The pod lead must be an existing employee who belongs to this pod.",
        "This employee is a pod lead. Choose a different lead for the pod before moving or deleting them.",
    ),
    "brand_processes_process_id_fkey": (
        "process_id",
        "The selected process does not exist.",
        "This process is used by one or more brands. Remove it from those brands first.",
    ),
    "employee_assignments_employee_id_fkey": ("employee_id", "The selected employee does not exist.", ""),
    "employee_assignments_brand_process_id_fkey": (
        "brand_process_id",
        "The selected brand process does not exist.",
        "",
    ),
    "weekly_off_rules_employee_id_fkey": ("employee_id", "The selected employee does not exist.", ""),
    "leaves_employee_id_fkey": ("employee_id", "The selected employee does not exist.", ""),
    "comp_offs_employee_id_fkey": ("employee_id", "The selected employee does not exist.", ""),
    "roster_entries_employee_id_fkey": (
        "employee_id",
        "",
        "This employee appears in saved rosters. Set their status to INACTIVE instead of deleting them.",
    ),
    "roster_assignments_brand_process_id_fkey": (
        "brand_process_id",
        "",
        "This brand's processes appear in saved rosters. Mark the brand inactive instead of deleting it.",
    ),
}

# Check constraints that partial updates can trip (create requests are
# validated by Pydantic first): (field, message).
_CHECK_MESSAGES: dict[str, tuple[str, str]] = {
    "leaves_date_order_check": ("end_date", "end_date must be on or after start_date."),
    "comp_offs_expiry_check": ("expires_on", "expires_on must be after earned_on."),
    "comp_offs_schedule_window_check": (
        "scheduled_for",
        "scheduled_for must be after earned_on and on or before expires_on.",
    ),
    "comp_offs_scheduled_status_check": (
        "scheduled_for",
        "An APPROVED or TAKEN comp-off needs a scheduled_for date.",
    ),
    "employees_email_check": ("email", "Enter a valid email address."),
}

# SQLSTATE classes that mean "the database cannot be reached or is overloaded".
_UNAVAILABLE_PREFIXES = ("08", "53", "57P", "28", "3D")


def translate_db_error(err: DbError) -> ApiError:
    """Map a PostgreSQL error to the API error a client should see."""
    state = err.sqlstate
    constraint = err.constraint or ""

    if state == "23505" or state == "23P01":  # unique / exclusion violation
        field, message = _DUPLICATE_MESSAGES.get(
            constraint, (None, "This record conflicts with an existing record.")
        )
        code = "duplicate" if state == "23505" else "overlap"
        return ApiError(409, code, message, field=field)

    if state in ("23503", "23001"):  # foreign_key_violation / restrict_violation
        field, missing_message, in_use_message = _FOREIGN_KEY_MESSAGES.get(constraint, (None, "", ""))
        # PostgreSQL <= 17 reports a blocked delete/update of a *referenced*
        # row as 23503, PostgreSQL 18+ as 23001. Both name the referencing
        # table, so: if the statement wrote to a different table than the one
        # holding the foreign key, the written row is still in use elsewhere.
        referenced_side = state == "23001" or (
            err.target_table is not None and err.table is not None and err.table != err.target_table
        )
        if referenced_side:
            return ApiError(
                409,
                "in_use",
                in_use_message or "This record is still used by other records and cannot be changed this way.",
            )
        return ApiError(
            422,
            "invalid_reference",
            missing_message or "A referenced record does not exist.",
            field=field,
        )

    if state in ("23514", "23502") or state.startswith("22"):
        field, message = _CHECK_MESSAGES.get(
            constraint, (None, "The request contains a value the database does not accept.")
        )
        return ApiError(422, "invalid_input", message, field=field)

    if state in ("40001", "40P01"):  # serialization failure / deadlock
        return ApiError(409, "concurrent_update", "Another change happened at the same time. Please retry.")

    if state == "57014":  # statement timeout
        return ApiError(503, "database_timeout", "The database took too long to respond. Try again.")

    if state.startswith(_UNAVAILABLE_PREFIXES):
        return DatabaseUnavailable()

    if state in ("42P01", "42703"):  # undefined table / column: migration not applied
        return ApiError(
            503,
            "database_schema_missing",
            "The database schema is missing or out of date. Apply the migrations in supabase/migrations.",
        )

    return ApiError(500, "internal_error", "An unexpected error occurred.")


# --------------------------------------------------------------------------- #
# FastAPI wiring
# --------------------------------------------------------------------------- #


def _field_from_location(location: tuple[Any, ...] | list[Any]) -> str | None:
    # ("body", "email") -> "email"; ("query", "limit") -> "limit"; ("path", "employee_id")
    parts = [str(part) for part in location if part not in ("body", "query", "path")]
    return ".".join(parts) or None


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def _api_error(_: Request, exc: ApiError) -> JSONResponse:
        return exc.to_response()

    @app.exception_handler(DbError)
    async def _db_error(request: Request, exc: DbError) -> JSONResponse:
        api_error = translate_db_error(exc)
        log = logger.error if api_error.status_code >= 500 else logger.info
        # Log SQLSTATE and constraint only: the server message can contain row data.
        log(
            "database error %s (constraint=%s, table=%s) on %s %s -> %s",
            exc.sqlstate, exc.constraint, exc.table, request.method, request.url.path, api_error.code,
        )
        return api_error.to_response()

    @app.exception_handler(RequestValidationError)
    async def _validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        details = []
        for item in exc.errors():
            message = str(item.get("msg", "Invalid value"))
            # Pydantic prefixes messages from our own validators with "Value error, ".
            message = message.removeprefix("Value error, ")
            details.append(ErrorDetail(field=_field_from_location(item.get("loc", ())), message=message))
        first = details[0] if details else None
        return ApiError(
            422,
            "validation_error",
            first.message if first and len(details) == 1 else "Some fields are invalid.",
            field=first.field if first and len(details) == 1 else None,
            details=details,
        ).to_response()

    @app.exception_handler(StarletteHTTPException)
    async def _http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        codes = {404: "not_found", 405: "method_not_allowed"}
        message = exc.detail if isinstance(exc.detail, str) else "Request failed."
        response = ApiError(exc.status_code, codes.get(exc.status_code, "http_error"), message).to_response()
        if exc.headers:
            response.headers.update(exc.headers)
        return response

    @app.exception_handler(Exception)
    async def _unexpected(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("unhandled error on %s %s", request.method, request.url.path)
        return ApiError(500, "internal_error", "An unexpected error occurred.").to_response()
