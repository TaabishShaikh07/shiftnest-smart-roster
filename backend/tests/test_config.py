import ssl

import pytest

from app.config import ConfigError, get_settings, parse_database_url

SUPABASE_POOLER = (
    "postgresql://postgres.abcdefghijklmnop:p%40ss%3Aw0rd%2F@aws-0-ap-south-1.pooler.supabase.com:6543/postgres"
)


def test_parses_supabase_pooler_url_with_encoded_password():
    s = parse_database_url(SUPABASE_POOLER)
    assert s.host == "aws-0-ap-south-1.pooler.supabase.com"
    assert s.port == 6543
    assert s.user == "postgres.abcdefghijklmnop"
    assert s.password == "p@ss:w0rd/"
    assert s.database == "postgres"
    assert s.ssl_mode == "require"


def test_password_never_appears_in_repr():
    s = parse_database_url(SUPABASE_POOLER)
    assert "p@ss" not in repr(s)
    assert "w0rd" not in repr(s)


def test_defaults_port_and_database():
    s = parse_database_url("postgres://user:pw@db.example.com")
    assert (s.port, s.database) == (5432, "postgres")


def test_sslmode_require_means_tls_without_verification():
    # pg8000: True = TLS, certificate not verified.
    assert parse_database_url("postgresql://u:p@h/db").ssl_context() is True


def test_sslmode_disable_means_no_tls():
    assert parse_database_url("postgresql://u:p@localhost/db?sslmode=disable").ssl_context() is False


def test_sslmode_verify_full_builds_a_verifying_context():
    context = parse_database_url("postgresql://u:p@h/db?sslmode=verify-full").ssl_context()
    assert isinstance(context, ssl.SSLContext)
    assert context.verify_mode == ssl.CERT_REQUIRED
    assert context.check_hostname is True


@pytest.mark.parametrize(
    "url",
    [
        "mysql://u:p@h/db",
        "postgresql:///db",
        "postgresql://h/db",
        "postgresql://u:p@h:notaport/db",
        "postgresql://u:p@h/db?sslmode=prefer",
    ],
)
def test_rejects_unusable_urls(url):
    with pytest.raises(ConfigError):
        parse_database_url(url)


def test_error_messages_do_not_contain_the_password():
    with pytest.raises(ConfigError) as info:
        parse_database_url("postgresql://u:SuperSecret123@h:99999999/db")
    assert "SuperSecret123" not in str(info.value)


def test_missing_database_url_is_reported_not_raised(monkeypatch):
    settings = get_settings()
    assert settings.database is None
    assert settings.database_error == "DATABASE_URL is not set on the server."
    assert settings.business_timezone == "Asia/Kolkata"


def test_invalid_database_url_is_reported_not_raised(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "mysql://u:secret@h/db")
    monkeypatch.setenv("BUSINESS_TIMEZONE", "UTC")
    get_settings.cache_clear()
    settings = get_settings()
    assert settings.database is None
    assert "postgresql://" in settings.database_error
    assert "secret" not in settings.database_error
    assert settings.business_timezone == "UTC"
