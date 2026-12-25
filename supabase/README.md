# Database: Supabase PostgreSQL

```
supabase/
├── migrations/
│   ├── 20261225120000_initial_schema.sql   # all tables, constraints, indexes, RLS
│   └── 20261226090000_auth.sql             # app users + login sessions (RLS, no policies)
├── seed.sql                                # realistic sample dataset
└── tests/
    ├── 01_constraints.sql                  # proves the schema rejects invalid data
    └── 02_seed_checks.sql                  # proves the dataset matches the brief
```

All four files are **safe to run more than once**:
- The migration uses `IF NOT EXISTS` everywhere and never drops anything.
- The seed upserts rows by their codes, so running it again updates them in place instead of duplicating them.
- The constraint tests roll back every row they create.
- The seed checks only read data.

## Running it in the Supabase dashboard (no CLI needed)

1. Create a free project at [supabase.com](https://supabase.com) (New project, then pick a region close to you).
2. Open **SQL Editor**, click **New query**, paste the whole of
   `migrations/20261225120000_initial_schema.sql` and click **Run**. Then do the
   same with `migrations/20261226090000_auth.sql`.
3. In a new query, paste `seed.sql` and click **Run**.
4. Optional: run `tests/01_constraints.sql`, then `tests/02_seed_checks.sql`.
   Each one either ends with a results table (all passed) or stops with an error
   listing exactly what failed.
5. Check **Table Editor**: you should see 18 tables, 34 employees and 25 brands.
   No users are seeded: create them with `python -m app.cli create-user` (see backend/README.md).

## Connecting the backend (from Phase 3)

The FastAPI backend connects to PostgreSQL directly, so it needs **one** value:

| Value | Put it in | Notes |
|---|---|---|
| Connection string, **Transaction pooler** (dashboard: **Connect**) | `DATABASE_URL` | **Secret.** Backend only |

Put it in a local `.env` file (gitignored) and, when you deploy, in Vercel's
environment variables. Never commit it and never give it a `VITE_` prefix.
The backend does not use the Supabase API keys (`anon`, `service_role`), so
they don't need to be stored anywhere. Details: `backend/README.md`.

## Security model

Every table has **Row Level Security enabled with no policies**. Supabase's
public `anon` key, which is safe to expose, can therefore read and write
nothing through Supabase's Data API. All data access goes through the FastAPI
backend, which connects as the database owner (`postgres`). Table owners are
not subject to RLS, so the backend can still read and write. If the browser
ever needs direct access, add narrowly scoped policies in a new migration.

## Data model in one paragraph

Employees belong to **pods**, and each pod's lead must be one of its members.
**Brands** run **processes** through `brand_processes`. Each of these has its
own operating calendar (`ALL_DAYS` = 365-day, `DAILY_EXCEPT_HOLIDAYS`,
`MON_SAT_EXCEPT_HOLIDAYS`), a minimum staff level and a shift window, so one
brand's CS can run 365 days while its retention team works Monday to Saturday.
`coverage_requirements` raise or lower the minimum on particular weekdays or
dates. `employee_assignments` link people to brand processes as `PRIMARY`
(regular work) or `BACKUP` (trained cover). Because a person can have many
assignments, one employee can cover several brands, and a brand counts as
"single-resource" when exactly one person holds all of its primary
assignments. Availability comes from `weekly_off_rules` (`FIXED` = mandatory,
`PREFERRED` = soft), `public_holidays`, `leaves` and `comp_offs`. Generated
rosters are stored as versions (`rosters`) of per-person, per-day cells
(`roster_entries`), with the brand processes each person covers that day
(`roster_assignments`), detected conflicts (`roster_issues`) and an audit
trail (`roster_changes`).

## Compatibility

Tested by running the migration (three times), the seed (twice) and both test files
on PostgreSQL **16.4, 17.5, 18.7 and 19.0**, each under the `UTC` and `Asia/Kolkata`
session time zones. PostgreSQL 15 was checked on a pre-release build without the
`btree_gist` extension. Supabase projects run PostgreSQL 15 or 17.

Two version notes:
- No CHECK constraint depends on the session time zone, and a test enforces this.
- Deleting a row still referenced by an `ON DELETE RESTRICT` foreign key fails on
  every version, but the error code differs. PostgreSQL 17 and earlier report
  `23503` (foreign_key_violation); PostgreSQL 18+ reports `23001`
  (restrict_violation). Application code must treat both as "still in use".

## Assumptions (documented, and configurable in the data)

- Day of week: 0 = Sunday … 6 = Saturday.
- Shifts start and end on the same day (no overnight shifts).
- A public holiday is a day off only for processes whose calendar excludes holidays. 365-day processes work through it, and staff who do may earn a comp-off.
- Brand-specific holidays or closures (e.g. a regional festival one client observes) are a dated `coverage_requirements` row with `min_staff = 0` for that brand's processes. No separate holiday table is needed.
- Minimum-staff override precedence: a specific date beats a weekday rule, which beats the process default. A date override of 0 means the process is closed that day.
- Employees and brand processes that appear in roster history cannot be deleted; deactivate them instead (`status = 'INACTIVE'` / `is_active = false`).
- Rules that span many rows, such as "every operating process is staffed today", are checked by the scheduling validator, not by database constraints. That way violations can be reported and explained instead of silently blocked.
