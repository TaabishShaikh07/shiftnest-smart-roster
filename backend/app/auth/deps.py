"""FastAPI dependencies for authentication and authorization.

``authorize`` is attached to every protected router in ``app.main``, so a new
endpoint is protected by default: it needs a valid session, READ for GET/HEAD
and EDIT (plus the CSRF header) for anything that changes data. Endpoints
that need more (generate, publish, ...) add ``require(Permission.X)``.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, Request

from app.auth.permissions import Permission
from app.auth.sessions import SESSION_COOKIE, AuthService, CurrentUser
from app.errors import ApiError, Forbidden, NotAuthenticated
from app.routers.deps import DbDep

SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
# Cross-site requests cannot set a custom header without a CORS preflight,
# which this API never approves (it has no CORS middleware). Together with
# the SameSite=Strict cookie this blocks cross-site request forgery.
CSRF_HEADER = "X-Requested-With"
CSRF_VALUE = "DataStraw"


def check_csrf(request: Request) -> None:
    if request.method not in SAFE_METHODS and request.headers.get(CSRF_HEADER) != CSRF_VALUE:
        raise ApiError(403, "csrf_check_failed", f"Missing {CSRF_HEADER} header.")


def current_user(request: Request, db: DbDep) -> CurrentUser:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise NotAuthenticated()
    user = AuthService(db).user_for_token(token)
    if user is None:
        raise NotAuthenticated("Your session has expired or was signed out. Sign in again.")
    return user


CurrentUserDep = Annotated[CurrentUser, Depends(current_user)]


def ensure(user: CurrentUser, permission: Permission) -> None:
    if not user.can(permission):
        raise Forbidden(f"Your role ({user.role}) does not allow this action ({permission}).")


def authorize(request: Request, user: CurrentUserDep) -> CurrentUser:
    check_csrf(request)
    ensure(user, Permission.READ if request.method in SAFE_METHODS else Permission.EDIT)
    return user


def require(permission: Permission) -> Callable[[CurrentUser], CurrentUser]:
    def dependency(user: CurrentUserDep) -> CurrentUser:
        ensure(user, permission)
        return user

    dependency.__name__ = f"require_{permission}"
    return dependency
