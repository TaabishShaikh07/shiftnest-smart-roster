"""Administration commands. Users are managed here only; the API has no user endpoints.

Run from backend/ with DATABASE_URL set (for example ``--env-file``-style via
your shell, or ``set -a; . ../.env; set +a`` in Git Bash):

    python -m app.cli create-user --username priya --display-name "Priya Shah" --role MANAGER
    python -m app.cli set-password --username priya
    python -m app.cli deactivate-user --username priya    # also ends all their sessions

The password is read with a hidden prompt (twice). For scripts, set
DATASTRAW_NEW_PASSWORD instead; it is never printed.
"""

from __future__ import annotations

import argparse
import getpass
import os
import re
import sys

from app.auth.passwords import hash_password, password_problem
from app.auth.permissions import Role
from app.config import get_settings
from app.db import Database

USERNAME_RE = re.compile(r"^[a-z0-9._-]{3,50}$")


def _read_password(username: str) -> str:
    password = os.environ.get("DATASTRAW_NEW_PASSWORD")
    if password is None:
        password = getpass.getpass("New password: ")
        if getpass.getpass("Repeat password: ") != password:
            raise SystemExit("Passwords do not match.")
    problem = password_problem(password, username)
    if problem:
        raise SystemExit(problem)
    return password


def _database() -> Database:
    settings = get_settings()
    if settings.database is None:
        raise SystemExit(f"Database not configured: {settings.database_error}")
    return Database(settings.database)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    create = sub.add_parser("create-user")
    create.add_argument("--username", required=True)
    create.add_argument("--display-name", required=True)
    create.add_argument("--role", required=True, choices=[r.value for r in Role])
    for name in ("set-password", "deactivate-user"):
        sub.add_parser(name).add_argument("--username", required=True)
    args = parser.parse_args(argv)

    username = args.username.strip().lower()
    if not USERNAME_RE.match(username):
        raise SystemExit("Username must be 3-50 characters: a-z, 0-9, '.', '_' or '-'.")
    db = _database()
    try:
        with db.transaction():
            if args.command == "create-user":
                password_hash = hash_password(_read_password(username))
                db.execute(
                    "insert into public.app_users (username, display_name, role, password_hash)"
                    " values (:u, :d, :r, :h)",
                    {"u": username, "d": args.display_name.strip(), "r": args.role, "h": password_hash},
                    target_table="app_users")
                print(f"Created {args.role} user {username}.")
            elif args.command == "set-password":
                password_hash = hash_password(_read_password(username))
                row = db.fetch_one(
                    "update public.app_users set password_hash = :h, failed_attempts = 0, locked_until = null"
                    " where username = :u returning id", {"u": username, "h": password_hash}, target_table="app_users")
                if row is None:
                    raise SystemExit(f"No user {username}.")
                db.execute("delete from public.user_sessions where user_id = :id", {"id": row["id"]})
                print(f"Password changed for {username}; their sessions were ended.")
            else:
                row = db.fetch_one("update public.app_users set is_active = false where username = :u returning id",
                                   {"u": username}, target_table="app_users")
                if row is None:
                    raise SystemExit(f"No user {username}.")
                db.execute("delete from public.user_sessions where user_id = :id", {"id": row["id"]})
                print(f"Deactivated {username}; their sessions were ended.")
    finally:
        db.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
