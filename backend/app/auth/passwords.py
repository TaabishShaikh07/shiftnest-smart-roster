"""Password hashing with PBKDF2-HMAC-SHA256 from the Python standard library.

Stored format: ``pbkdf2_sha256$<iterations>$<salt b64>$<hash b64>``. The
iteration count is stored with each hash, so it can be raised later without
breaking existing passwords. 600,000 iterations follows the OWASP Password
Storage Cheat Sheet recommendation for PBKDF2-HMAC-SHA256.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
from functools import cache

ALGORITHM = "pbkdf2_sha256"
DEFAULT_ITERATIONS = 600_000
MIN_PASSWORD_LENGTH = 12
MAX_PASSWORD_LENGTH = 256  # bounds the hashing work an attacker can request


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def hash_password(password: str, *, iterations: int = DEFAULT_ITERATIONS) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return f"{ALGORITHM}${iterations}${_b64(salt)}${_b64(digest)}"


def verify_password(password: str, stored: str) -> bool:
    """Constant-time check; False for any malformed hash or oversized password."""
    if len(password) > MAX_PASSWORD_LENGTH:
        return False
    try:
        algorithm, iterations_text, salt_b64, digest_b64 = stored.split("$")
        iterations = int(iterations_text)
        if algorithm != ALGORITHM or not 1_000 <= iterations <= 10_000_000:
            return False
        salt = base64.b64decode(salt_b64, validate=True)
        expected = base64.b64decode(digest_b64, validate=True)
    except ValueError:
        return False
    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return hmac.compare_digest(actual, expected)


def password_problem(password: str, username: str) -> str | None:
    """Why a new password is unacceptable, or None."""
    if len(password) < MIN_PASSWORD_LENGTH:
        return f"Password must be at least {MIN_PASSWORD_LENGTH} characters."
    if len(password) > MAX_PASSWORD_LENGTH:
        return f"Password must be at most {MAX_PASSWORD_LENGTH} characters."
    if username.lower() in password.lower():
        return "Password must not contain the username."
    return None


@cache
def dummy_hash() -> str:
    """Verified against when the username does not exist, so a login attempt
    takes about the same time whether or not the account exists. Created on
    first use, not at import, to keep cold starts fast."""
    return hash_password(secrets.token_urlsafe(16))
