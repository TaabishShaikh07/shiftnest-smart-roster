"""Login sessions stored in PostgreSQL.

The browser holds a random 256-bit token in an HttpOnly cookie; the database
stores only its SHA-256, so a leaked sessions table gives no usable logins.
Sessions have an absolute lifetime (SESSION_TTL_HOURS) and are deleted on
logout. Repeated wrong passwords lock the account for a while.
"""

from __future__ import annotations

import hashlib
import re
import secrets
from dataclasses import dataclass

from app.auth.passwords import MAX_PASSWORD_LENGTH, dummy_hash, verify_password
from app.auth.permissions import Permission, permissions_for
from app.db import Database

SESSION_COOKIE = "ds_session"
MAX_FAILED_ATTEMPTS = 5
LOCKOUT_MINUTES = 15
_TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{20,128}$")


@dataclass(frozen=True)
class CurrentUser:
    id: int
    username: str
    display_name: str
    role: str

    @property
    def permissions(self) -> frozenset[Permission]:
        return permissions_for(self.role)

    def can(self, permission: Permission) -> bool:
        return permission in self.permissions


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def _user(row: dict) -> CurrentUser:
    return CurrentUser(int(row["id"]), row["username"], row["display_name"], row["role"])


class AuthService:
    def __init__(self, db: Database) -> None:
        self.db = db

    def login(self, username: str, password: str, ttl_hours: int) -> tuple[CurrentUser, str] | None:
        """A new session for valid credentials, else None (same answer for every failure)."""
        username = username.strip().lower()
        if len(password) > MAX_PASSWORD_LENGTH:
            return None
        with self.db.transaction():
            row = self.db.fetch_one(
                "select id, username, display_name, role, password_hash, is_active,"
                " coalesce(locked_until > now(), false) as locked"
                " from public.app_users where username = :u for update", {"u": username})
            if row is None:
                verify_password(password, dummy_hash())  # same work as a real check
                return None
            valid = verify_password(password, row["password_hash"])  # always verify: equal timing
            if row["locked"] or not row["is_active"]:
                return None
            if not valid:
                self.db.execute(
                    "update public.app_users set"
                    " failed_attempts = case when failed_attempts + 1 >= :max then 0 else failed_attempts + 1 end,"
                    " locked_until = case when failed_attempts + 1 >= :max"
                    "   then now() + make_interval(mins => cast(:mins as int)) else locked_until end"
                    " where id = :id",
                    {"max": MAX_FAILED_ATTEMPTS, "mins": LOCKOUT_MINUTES, "id": row["id"]}, target_table="app_users")
                return None
            self.db.execute(
                "update public.app_users set failed_attempts = 0, locked_until = null, last_login_at = now()"
                " where id = :id", {"id": row["id"]}, target_table="app_users")
            self.db.execute("delete from public.user_sessions where expires_at <= now()", target_table="user_sessions")
            token = secrets.token_urlsafe(32)
            self.db.execute(
                "insert into public.user_sessions (user_id, token_hash, expires_at)"
                " values (:id, :h, now() + make_interval(hours => cast(:ttl as int)))",
                {"id": row["id"], "h": token_hash(token), "ttl": ttl_hours}, target_table="user_sessions")
            return _user(row), token

    def user_for_token(self, token: str) -> CurrentUser | None:
        if not _TOKEN_RE.match(token):
            return None
        with self.db.transaction(readonly=True):
            row = self.db.fetch_one(
                "select u.id, u.username, u.display_name, u.role from public.user_sessions s"
                " join public.app_users u on u.id = s.user_id"
                " where s.token_hash = :h and s.expires_at > now() and u.is_active",
                {"h": token_hash(token)})
        return _user(row) if row else None

    def logout(self, token: str) -> None:
        if not _TOKEN_RE.match(token):
            return
        with self.db.transaction():
            self.db.execute("delete from public.user_sessions where token_hash = :h", {"h": token_hash(token)},
                            target_table="user_sessions")
