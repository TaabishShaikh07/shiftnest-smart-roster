-- =============================================================================
-- Authentication: application users and login sessions
--
-- A new migration (the initial schema is unchanged). Used only by the FastAPI
-- backend:
--   * app_users.password_hash holds a salted PBKDF2-SHA256 hash, never a
--     password. Users are created with `python -m app.cli create-user`; there
--     is no self-registration and no API that creates users or changes roles.
--   * user_sessions.token_hash holds the SHA-256 of the random session token
--     kept in the browser's HttpOnly cookie, so a database leak does not give
--     usable sessions.
-- RLS is enabled with no policies, like every other table: Supabase's public
-- Data API (anon key) can read nothing; only the backend can.
-- =============================================================================

create table if not exists public.app_users (
  id              bigint generated always as identity primary key,
  username        text not null
                    check (username = lower(username) and username ~ '^[a-z0-9._-]{3,50}$'),
  display_name    text not null check (length(btrim(display_name)) between 1 and 100),
  role            text not null check (role in ('VIEWER', 'PLANNER', 'MANAGER')),
  password_hash   text not null check (password_hash like 'pbkdf2_sha256$%'),
  is_active       boolean not null default true,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until    timestamptz,
  last_login_at   timestamptz,
  created_at      timestamptz not null default now(),
  constraint app_users_username_key unique (username)
);

create table if not exists public.user_sessions (
  id           bigint generated always as identity primary key,
  user_id      bigint not null references public.app_users (id) on delete cascade,
  token_hash   text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  constraint user_sessions_token_hash_key unique (token_hash),
  constraint user_sessions_expiry_after_creation check (expires_at > created_at)
);

create index if not exists user_sessions_user_idx on public.user_sessions (user_id);
create index if not exists user_sessions_expires_idx on public.user_sessions (expires_at);

alter table public.app_users enable row level security;
alter table public.user_sessions enable row level security;
