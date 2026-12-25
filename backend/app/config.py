"""Server configuration, read from environment variables.

The only secret is ``DATABASE_URL``, the PostgreSQL connection string of the
Supabase project. It is read on the server only: nothing here is ever sent to
the browser, and Vite never exposes variables without a ``VITE_`` prefix.

A missing or malformed ``DATABASE_URL`` does not stop the app from starting.
``/api/health`` keeps working, and database endpoints answer 503 with a clear
reason, which makes a misconfigured deployment easy to diagnose.
"""

from __future__ import annotations

import os
import ssl
from dataclasses import dataclass, field
from functools import lru_cache
from urllib.parse import parse_qs, unquote, urlsplit

# libpq-style sslmode values supported here, from weakest to strongest.
#   disable     : no TLS (only for a database on your own machine)
#   require     : TLS, but the server certificate is not verified (libpq default
#                 behaviour for "require"; protects against passive eavesdropping)
#   verify-full : TLS, certificate verified against `sslrootcert` (or the system
#                 CA store) and the host name checked
SSL_MODES = ("disable", "require", "verify-full")

DEFAULT_BUSINESS_TIMEZONE = "Asia/Kolkata"


class ConfigError(ValueError):
    """A configuration value is present but unusable. Never contains secrets."""


@dataclass(frozen=True)
class DatabaseSettings:
    host: str
    port: int
    database: str
    user: str
    # repr=False keeps the password out of logs, tracebacks and debug output.
    password: str = field(repr=False)
    ssl_mode: str = "require"
    ssl_root_cert: str | None = None
    # Server-side limit for one statement; the socket timeout is a little
    # longer so the server's own error arrives first.
    statement_timeout_ms: int = 15_000
    socket_timeout_s: float = 20.0

    def ssl_context(self) -> ssl.SSLContext | bool:
        """Value for pg8000's ``ssl_context`` argument.

        pg8000 treats ``True`` as "TLS without certificate verification" and
        ``False`` as "no TLS"; verification needs an explicit SSLContext.
        """
        if self.ssl_mode == "disable":
            return False
        if self.ssl_mode == "require":
            return True
        context = ssl.create_default_context(cafile=self.ssl_root_cert)
        context.check_hostname = True
        context.verify_mode = ssl.CERT_REQUIRED
        return context


def parse_database_url(url: str) -> DatabaseSettings:
    """Parse ``postgresql://user:password@host:port/database?sslmode=...``.

    User name and password must be URL-encoded if they contain special
    characters (Supabase passwords often do): e.g. ``@`` becomes ``%40``.
    """
    try:
        parts = urlsplit(url.strip())
        port = parts.port or 5432
    except ValueError as exc:  # e.g. a non-numeric port
        raise ConfigError(f"DATABASE_URL is not a valid URL ({exc}).") from None

    if parts.scheme not in ("postgresql", "postgres"):
        raise ConfigError("DATABASE_URL must start with postgresql://")
    if not parts.hostname:
        raise ConfigError("DATABASE_URL has no host name.")
    if not parts.username:
        raise ConfigError("DATABASE_URL has no user name.")

    query = {key: values[-1] for key, values in parse_qs(parts.query).items()}
    ssl_mode = query.get("sslmode", "require")
    if ssl_mode not in SSL_MODES:
        raise ConfigError(f"Unsupported sslmode {ssl_mode!r}; use one of: {', '.join(SSL_MODES)}.")

    return DatabaseSettings(
        host=parts.hostname,
        port=port,
        database=unquote(parts.path.lstrip("/")) or "postgres",
        user=unquote(parts.username),
        password=unquote(parts.password or ""),
        ssl_mode=ssl_mode,
        ssl_root_cert=query.get("sslrootcert"),
    )


@dataclass(frozen=True)
class Settings:
    database: DatabaseSettings | None
    # Why the database is unusable, when it is (shown in 503 responses).
    database_error: str | None
    # Time zone that defines "today" for dashboard summaries.
    business_timezone: str
    # APP_ENV=production: session cookies are sent over HTTPS only and the
    # interactive API docs are switched off.
    production: bool = False
    # Absolute lifetime of a login session.
    session_ttl_hours: int = 8


@lru_cache
def get_settings() -> Settings:
    url = os.environ.get("DATABASE_URL", "").strip()
    database: DatabaseSettings | None = None
    error: str | None = None
    if not url:
        error = "DATABASE_URL is not set on the server."
    else:
        try:
            database = parse_database_url(url)
        except ConfigError as exc:
            error = str(exc)
    timezone = os.environ.get("BUSINESS_TIMEZONE", "").strip() or DEFAULT_BUSINESS_TIMEZONE
    app_env = os.environ.get("APP_ENV", "").strip().lower() or "development"
    if app_env not in ("development", "production"):
        app_env = "production"  # fail safe: an unknown value gets the strict settings
    try:
        ttl = int(os.environ.get("SESSION_TTL_HOURS", "").strip() or 8)
    except ValueError:
        ttl = 8
    return Settings(
        database=database,
        database_error=error,
        business_timezone=timezone,
        production=app_env == "production",
        session_ttl_hours=min(max(ttl, 1), 24),
    )
