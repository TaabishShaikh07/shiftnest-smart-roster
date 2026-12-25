-- =============================================================================
-- DataStraw Smart Roster Management: initial schema
--
-- Safe to re-run: every statement is idempotent (IF NOT EXISTS, or a DO block
-- that checks the catalog first). Running it twice leaves the database
-- unchanged and never drops data.
--
-- Conventions
--   * Surrogate primary keys: bigint identity. Human-readable natural keys
--     (`code`) are UNIQUE and are what the seed data and the UI refer to.
--   * Enumerations are text + CHECK constraints (easy to read and to extend
--     with a later migration, unlike Postgres ENUM types).
--   * day_of_week: 0 = Sunday ... 6 = Saturday (same as JavaScript getDay()
--     and Postgres EXTRACT(DOW)). Note: Python's date.weekday() is Monday = 0.
--   * Business rules that involve one row are CHECK constraints; uniqueness
--     and cross-table rules are UNIQUE / FOREIGN KEY / EXCLUDE constraints, so
--     the database rejects invalid data even if application code has a bug.
--   * Rules that span many rows (e.g. "every operating process has enough
--     staff today") are deliberately NOT database constraints: they are the
--     job of the scheduling validator (Phase 7), which must be able to report
--     violations instead of refusing to save them.
-- =============================================================================

-- btree_gist lets one EXCLUDE constraint combine "same employee" (=) with
-- "overlapping dates" (&&). Supabase installs extensions into the
-- `extensions` schema; creating it here keeps plain Postgres compatible.
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

-- -----------------------------------------------------------------------------
-- 1. Team structure
-- -----------------------------------------------------------------------------

create table if not exists public.pods (
  id               bigint generated always as identity primary key,
  code             text not null unique check (code ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$'),
  name             text not null unique check (length(btrim(name)) > 0),
  focus_area       text,
  -- Foreign key added below (needs employees to exist first).
  lead_employee_id bigint,
  created_at       timestamptz not null default now()
);

create table if not exists public.employees (
  id                   bigint generated always as identity primary key,
  code                 text not null unique check (code ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$'),
  full_name            text not null check (length(btrim(full_name)) > 0),
  email                text not null check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  job_title            text not null,
  pod_id               bigint not null references public.pods (id) on delete restrict,
  status               text not null default 'ACTIVE'
                         check (status in ('ACTIVE', 'NOTICE', 'INACTIVE')),
  -- Contracted weekly offs (1 = six-day week, 2 = five-day week).
  weekly_offs_per_week smallint not null default 1 check (weekly_offs_per_week between 0 and 3),
  created_at           timestamptz not null default now(),
  -- Target of the pod-lead composite foreign key below.
  constraint employees_id_pod_key unique (id, pod_id)
);

create unique index if not exists employees_email_lower_key on public.employees (lower(email));
create index if not exists employees_pod_id_idx on public.employees (pod_id);

-- A pod lead must be a member of the pod they lead. The composite foreign key
-- (lead_employee_id, id) -> employees (id, pod_id) enforces this in the
-- database. ON DELETE RESTRICT: reassign the lead before deleting them.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'pods_lead_member_fkey') then
    alter table public.pods
      add constraint pods_lead_member_fkey
      foreign key (lead_employee_id, id) references public.employees (id, pod_id)
      on update restrict on delete restrict;
  end if;
end
$$;

create table if not exists public.brands (
  id         bigint generated always as identity primary key,
  code       text not null unique check (code ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$'),
  name       text not null unique check (length(btrim(name)) > 0),
  pod_id     bigint not null references public.pods (id) on delete restrict,
  category   text,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists brands_pod_id_idx on public.brands (pod_id);

create table if not exists public.processes (
  id          bigint generated always as identity primary key,
  code        text not null unique check (code ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$'),
  name        text not null unique check (length(btrim(name)) > 0),
  description text,
  priority    text not null default 'STANDARD'
                check (priority in ('CRITICAL', 'HIGH', 'STANDARD')),
  created_at  timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 2. Working rules: the brand/process operating calendar (kept separate from
--    any individual employee's schedule)
-- -----------------------------------------------------------------------------

create table if not exists public.brand_processes (
  id            bigint generated always as identity primary key,
  brand_id      bigint not null references public.brands (id) on delete cascade,
  process_id    bigint not null references public.processes (id) on delete restrict,
  -- ALL_DAYS                : 365-day operation, including Sundays and holidays
  -- DAILY_EXCEPT_HOLIDAYS   : every day except public holidays
  -- MON_SAT_EXCEPT_HOLIDAYS : Sundays and public holidays off
  calendar_type text not null
                  check (calendar_type in ('ALL_DAYS', 'DAILY_EXCEPT_HOLIDAYS', 'MON_SAT_EXCEPT_HOLIDAYS')),
  -- Default minimum staff on an operating day; coverage_requirements overrides it.
  min_staff     smallint not null default 1 check (min_staff between 1 and 20),
  -- Same-day shift window. Overnight shifts are out of scope (documented assumption).
  shift_start   time not null default '09:00',
  shift_end     time not null default '18:00',
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  constraint brand_processes_brand_process_key unique (brand_id, process_id),
  constraint brand_processes_shift_order_check check (shift_end > shift_start)
);

create index if not exists brand_processes_process_id_idx on public.brand_processes (process_id);

-- Minimum staffing on specific days. Exactly one target per row: a weekday
-- (recurring) or a specific date (one-off). Resolution order used by the
-- scheduler: specific date > weekday > brand_processes.min_staff.
-- min_staff = 0 on a date means "this process does not operate that day".
create table if not exists public.coverage_requirements (
  id               bigint generated always as identity primary key,
  brand_process_id bigint not null references public.brand_processes (id) on delete cascade,
  day_of_week      smallint check (day_of_week between 0 and 6),
  specific_date    date,
  min_staff        smallint not null check (min_staff between 0 and 20),
  reason           text not null check (length(btrim(reason)) > 0),
  created_at       timestamptz not null default now(),
  constraint coverage_requirements_one_target_check
    check ((day_of_week is null) <> (specific_date is null))
);

create unique index if not exists coverage_requirements_weekday_key
  on public.coverage_requirements (brand_process_id, day_of_week) where day_of_week is not null;
create unique index if not exists coverage_requirements_date_key
  on public.coverage_requirements (brand_process_id, specific_date) where specific_date is not null;
create index if not exists coverage_requirements_brand_process_id_idx
  on public.coverage_requirements (brand_process_id);

-- Many-to-many: which employees handle which brand processes.
--   PRIMARY : does this work as part of their regular roster
--   BACKUP  : trained to cover it when the primary is unavailable
-- One row per (employee, brand process), so a person cannot be both.
create table if not exists public.employee_assignments (
  id               bigint generated always as identity primary key,
  employee_id      bigint not null references public.employees (id) on delete cascade,
  brand_process_id bigint not null references public.brand_processes (id) on delete cascade,
  assignment_role  text not null default 'PRIMARY'
                     check (assignment_role in ('PRIMARY', 'BACKUP')),
  created_at       timestamptz not null default now(),
  constraint employee_assignments_employee_bp_key unique (employee_id, brand_process_id)
);

create index if not exists employee_assignments_bp_role_idx
  on public.employee_assignments (brand_process_id, assignment_role);

-- -----------------------------------------------------------------------------
-- 3. Employee availability
-- -----------------------------------------------------------------------------

-- FIXED     : hard constraint (e.g. contractual Sunday off). Never overridden;
--             if it causes a coverage gap, the validator reports a HARD issue.
-- PREFERRED : soft preference. The scheduler may move it to keep a required
--             coverage day staffed, reporting a SOFT issue.
-- Employees with no rows have no preference: the scheduler picks their offs.
create table if not exists public.weekly_off_rules (
  id          bigint generated always as identity primary key,
  employee_id bigint not null references public.employees (id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  rule_type   text not null check (rule_type in ('FIXED', 'PREFERRED')),
  created_at  timestamptz not null default now(),
  constraint weekly_off_rules_employee_day_key unique (employee_id, day_of_week)
);

-- Whether a holiday is a day off is decided by each brand process's
-- calendar_type, not here, so the same holiday can be worked by 365-day
-- processes and observed by the others.
create table if not exists public.public_holidays (
  id           bigint generated always as identity primary key,
  holiday_date date not null unique,
  name         text not null check (length(btrim(name)) > 0),
  created_at   timestamptz not null default now()
);

-- Dated absences. TRAINING and UNAVAILABLE model ad-hoc unavailability that is
-- not HR leave (the PDF's "employee availability").
create table if not exists public.leaves (
  id           bigint generated always as identity primary key,
  employee_id  bigint not null references public.employees (id) on delete cascade,
  leave_type   text not null
                 check (leave_type in ('PLANNED', 'SICK', 'CASUAL', 'EMERGENCY', 'TRAINING', 'UNAVAILABLE')),
  start_date   date not null,
  end_date     date not null,
  status       text not null default 'PENDING'
                 check (status in ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
  reason       text,
  requested_at timestamptz not null default now(),
  decided_at   timestamptz,
  constraint leaves_date_order_check check (end_date >= start_date),
  -- A request is undecided exactly when it is PENDING.
  constraint leaves_decision_check check ((status = 'PENDING') = (decided_at is null)),
  -- The same employee cannot hold two live (pending/approved) leaves on
  -- overlapping dates. Rejected or cancelled requests do not block new ones.
  constraint leaves_no_overlap_excl exclude using gist (
    employee_id with =,
    daterange(start_date, end_date, '[]') with &&
  ) where (status in ('PENDING', 'APPROVED'))
);

-- Comp-off: credit earned by working on a holiday or off day.
--   EARNED   : credit available, not yet scheduled
--   APPROVED : scheduled for a date (the employee is off that day)
--   TAKEN    : the scheduled day has been used
--   EXPIRED / CANCELLED
create table if not exists public.comp_offs (
  id            bigint generated always as identity primary key,
  employee_id   bigint not null references public.employees (id) on delete cascade,
  earned_on     date not null,
  earned_reason text not null check (length(btrim(earned_reason)) > 0),
  status        text not null default 'EARNED'
                  check (status in ('EARNED', 'APPROVED', 'TAKEN', 'EXPIRED', 'CANCELLED')),
  scheduled_for date,
  expires_on    date not null,
  created_at    timestamptz not null default now(),
  constraint comp_offs_employee_earned_key unique (employee_id, earned_on),
  constraint comp_offs_expiry_check check (expires_on > earned_on),
  constraint comp_offs_schedule_window_check
    check (scheduled_for is null or (scheduled_for > earned_on and scheduled_for <= expires_on)),
  constraint comp_offs_scheduled_status_check
    check (status not in ('APPROVED', 'TAKEN') or scheduled_for is not null)
);

-- One live comp-off per employee per day.
create unique index if not exists comp_offs_employee_scheduled_key
  on public.comp_offs (employee_id, scheduled_for)
  where scheduled_for is not null and status in ('APPROVED', 'TAKEN');

-- -----------------------------------------------------------------------------
-- 4. Rosters (written by the scheduling engine from Phase 6 onwards)
-- -----------------------------------------------------------------------------

create table if not exists public.rosters (
  id                 bigint generated always as identity primary key,
  -- First day of the month the roster covers, e.g. 2027-01-01.
  -- (EXTRACT on a date is immutable; date_trunc on a date would implicitly
  -- convert it to timestamptz and depend on the session time zone.)
  month              date not null check (extract(day from month) = 1),
  version            integer not null check (version >= 1),
  status             text not null default 'DRAFT'
                       check (status in ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
  -- Version this one was regenerated from (for change-impact comparison).
  based_on_roster_id bigint references public.rosters (id) on delete set null,
  generated_by       text not null,
  generated_at       timestamptz not null default now(),
  published_at       timestamptz,
  notes              text,
  constraint rosters_month_version_key unique (month, version),
  -- Target of roster_entries' composite foreign key.
  constraint rosters_id_month_key unique (id, month),
  constraint rosters_published_at_check check (status <> 'PUBLISHED' or published_at is not null)
);

-- At most one published roster per month.
create unique index if not exists rosters_one_published_per_month_key
  on public.rosters (month) where status = 'PUBLISHED';

-- One cell of the roster grid: an employee's status on one date.
create table if not exists public.roster_entries (
  id           bigint generated always as identity primary key,
  roster_id    bigint not null,
  roster_month date not null,
  -- RESTRICT keeps roster history intact: deactivate employees instead of deleting.
  employee_id  bigint not null references public.employees (id) on delete restrict,
  work_date    date not null,
  -- W = working, WO = weekly off, L = leave/unavailable, H = holiday, CO = comp-off
  status       text not null check (status in ('W', 'WO', 'L', 'H', 'CO')),
  source       text not null default 'ENGINE' check (source in ('ENGINE', 'MANUAL')),
  -- Locked cells (typically manual edits) are preserved when re-planning.
  is_locked    boolean not null default false,
  note         text,
  constraint roster_entries_roster_fkey
    foreign key (roster_id, roster_month) references public.rosters (id, month) on delete cascade,
  -- The date must fall inside the roster's month. The explicit ::timestamp
  -- (without time zone) keeps this immutable and time-zone independent.
  constraint roster_entries_date_in_month_check
    check (date_trunc('month', work_date::timestamp)::date = roster_month),
  constraint roster_entries_roster_employee_date_key unique (roster_id, employee_id, work_date)
);

create index if not exists roster_entries_roster_date_idx on public.roster_entries (roster_id, work_date);
create index if not exists roster_entries_employee_date_idx on public.roster_entries (employee_id, work_date);

-- Which brand processes a working employee covers on that day.
create table if not exists public.roster_assignments (
  id               bigint generated always as identity primary key,
  roster_entry_id  bigint not null references public.roster_entries (id) on delete cascade,
  -- RESTRICT keeps roster history intact: deactivate processes instead of deleting.
  brand_process_id bigint not null references public.brand_processes (id) on delete restrict,
  is_backup_cover  boolean not null default false,
  constraint roster_assignments_entry_bp_key unique (roster_entry_id, brand_process_id)
);

create index if not exists roster_assignments_bp_idx on public.roster_assignments (brand_process_id);

-- Conflicts and coverage gaps found by the validator.
create table if not exists public.roster_issues (
  id               bigint generated always as identity primary key,
  roster_id        bigint not null references public.rosters (id) on delete cascade,
  issue_date       date not null,
  -- HARD = mandatory constraint violated (e.g. a required coverage day is
  -- unstaffed); SOFT = preference violated (e.g. preferred off day moved).
  severity         text not null check (severity in ('HARD', 'SOFT')),
  issue_code       text not null check (issue_code ~ '^[A-Z][A-Z0-9_]+$'),
  brand_process_id bigint references public.brand_processes (id) on delete set null,
  employee_id      bigint references public.employees (id) on delete set null,
  message          text not null check (length(btrim(message)) > 0),
  details          jsonb not null default '{}'::jsonb,
  status           text not null default 'OPEN'
                     check (status in ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')),
  -- Acknowledging or resolving an issue requires an explanation from a human.
  resolution_note  text,
  created_at       timestamptz not null default now(),
  constraint roster_issues_resolution_note_check
    check (status = 'OPEN' or length(btrim(coalesce(resolution_note, ''))) > 0)
);

create index if not exists roster_issues_roster_status_idx on public.roster_issues (roster_id, status, severity);
create index if not exists roster_issues_roster_date_idx on public.roster_issues (roster_id, issue_date);

-- Audit trail of every change made to a roster after generation.
create table if not exists public.roster_changes (
  id          bigint generated always as identity primary key,
  roster_id   bigint not null references public.rosters (id) on delete cascade,
  changed_at  timestamptz not null default now(),
  changed_by  text not null,
  change_type text not null
                check (change_type in ('CELL_EDIT', 'BACKUP_ASSIGNED', 'REGENERATED',
                                       'PUBLISHED', 'ISSUE_ACKNOWLEDGED', 'LEAVE_IMPACT')),
  employee_id bigint references public.employees (id) on delete set null,
  work_date   date,
  old_value   jsonb,
  new_value   jsonb,
  reason      text
);

create index if not exists roster_changes_roster_time_idx on public.roster_changes (roster_id, changed_at desc);

-- -----------------------------------------------------------------------------
-- 5. Security: Row Level Security on every table, with no policies.
--
-- Supabase exposes the public schema through its Data API to anyone holding
-- the public "anon" key. With RLS enabled and no policies, those clients can
-- read and write nothing. Only the FastAPI backend, using the server-side
-- service-role key (which bypasses RLS), can access the data. Policies can be
-- added later if the browser ever needs direct access.
-- -----------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'pods', 'employees', 'brands', 'processes', 'brand_processes',
    'coverage_requirements', 'employee_assignments', 'weekly_off_rules',
    'public_holidays', 'leaves', 'comp_offs', 'rosters', 'roster_entries',
    'roster_assignments', 'roster_issues', 'roster_changes'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end
$$;
