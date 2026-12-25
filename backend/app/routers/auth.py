"""Sign in, sign out and the current user. The only data routes without a session."""

from __future__ import annotations

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, Field

from app.auth.deps import CurrentUserDep, check_csrf
from app.auth.sessions import SESSION_COOKIE, AuthService, CurrentUser
from app.config import get_settings
from app.errors import COMMON_ERROR_RESPONSES, ApiError
from app.routers.deps import DbDep
from app.schemas.common import InputModel

router = APIRouter(prefix="/auth", tags=["auth"], responses=COMMON_ERROR_RESPONSES)


class LoginRequest(InputModel):
    username: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=1, max_length=256)


class UserResponse(BaseModel):
    id: int
    username: str
    display_name: str
    role: str
    permissions: list[str]


def _response(user: CurrentUser) -> UserResponse:
    return UserResponse(id=user.id, username=user.username, display_name=user.display_name, role=user.role,
                        permissions=sorted(user.permissions))


@router.post("/login", summary="Sign in (sets an HttpOnly session cookie)")
def login(request: Request, response: Response, db: DbDep, body: LoginRequest) -> UserResponse:
    check_csrf(request)
    settings = get_settings()
    result = AuthService(db).login(body.username, body.password, settings.session_ttl_hours)
    if result is None:
        # One message for unknown user, wrong password, locked or disabled account.
        raise ApiError(401, "invalid_credentials",
                       "Invalid username or password, or the account is temporarily locked.")
    user, token = result
    response.set_cookie(
        SESSION_COOKIE, token, max_age=settings.session_ttl_hours * 3600, path="/api",
        httponly=True, secure=settings.production, samesite="strict",
    )
    return _response(user)


@router.post("/logout", status_code=204, summary="Sign out (ends the session)")
def logout(request: Request, db: DbDep) -> Response:
    check_csrf(request)
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        AuthService(db).logout(token)
    response = Response(status_code=204)
    response.delete_cookie(SESSION_COOKIE, path="/api", httponly=True, secure=get_settings().production,
                           samesite="strict")
    return response


@router.get("/me", summary="The signed-in user and their permissions")
def me(user: CurrentUserDep) -> UserResponse:
    return _response(user)
