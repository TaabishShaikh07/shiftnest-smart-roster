"""Roles and what each may do. The single source of truth for authorization."""

from __future__ import annotations

from enum import StrEnum


class Permission(StrEnum):
    READ = "read"                # view any data
    EDIT = "edit"                # change master data, leaves, roster cells
    GENERATE = "generate"        # run the scheduling engine
    ACKNOWLEDGE = "acknowledge"  # acknowledge a roster issue
    RESOLVE = "resolve"          # resolve or reopen a roster issue
    PUBLISH = "publish"          # publish a roster (also with open conflicts)


class Role(StrEnum):
    VIEWER = "VIEWER"
    PLANNER = "PLANNER"
    MANAGER = "MANAGER"


ROLE_PERMISSIONS: dict[Role, frozenset[Permission]] = {
    Role.VIEWER: frozenset({Permission.READ}),
    Role.PLANNER: frozenset({Permission.READ, Permission.EDIT, Permission.GENERATE, Permission.ACKNOWLEDGE}),
    Role.MANAGER: frozenset(Permission),
}


def permissions_for(role: str) -> frozenset[Permission]:
    try:
        return ROLE_PERMISSIONS[Role(role)]
    except ValueError:
        return frozenset()  # unknown role: no access
