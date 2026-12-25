# Backend: FastAPI

Python API for the Smart Roster Management System. All routes live under `/api`.
Interactive documentation (try every endpoint in the browser): `/api/docs`.

## Layout

```
backend/
├── app/
│   ├── main.py          # FastAPI app (entrypoint `app.main:app`)
│   ├── config.py        # settings from environment variables (DATABASE_URL, ...)
│   ├── db.py            # one PostgreSQL connection per request, transactions
│   ├── errors.py        # error JSON shape; PostgreSQL error -> HTTP status
│   ├── routers/         # HTTP layer: paths, query parameters, status codes
│   ├── schemas/         # Pydantic models: request validation and response shapes
│   ├── services/        # business rules; each operation = one transaction
│   └── repositories/    # SQL, one class per table (the only layer with SQL)
├── tests/               # pytest: unit tests + integration tests (real PostgreSQL)
├── requirements.txt     # runtime deps (installed by Vercel): fastapi, pg8000
├── requirements-dev.txt # local-only: uvicorn, python-dotenv, pytest, httpx2
└── .python-version      # Python version for Vercel
```

A request flows **router → service → repository → PostgreSQL**. Routers never
contain SQL, and repositories never decide HTTP status codes.

## Local setup (Windows, Git Bash)

```bash
cd backend
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt
```

On macOS or Linux, use `.venv/bin/python` instead of `.venv/Scripts/python`.

### 1. Configure the database connection

1. Create the Supabase project and run the migration and seed (see `supabase/README.md`).
2. In the Supabase dashboard click **Connect** and copy the **Transaction pooler**
   connection string (host `...pooler.supabase.com`, port `6543`).
3. Copy `.env.example` (project root) to `.env` and set:

   ```
   DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?sslmode=require
   ```

   URL-encode special characters in the password (`@` → `%40`, `:` → `%3A`, `/` → `%2F`).

`.env` is gitignored. `DATABASE_URL` is read only by this backend: it has no
`VITE_` prefix, so Vite never sends it to the browser.

### 2. Run

```bash
# API on http://127.0.0.1:8000 (docs: http://127.0.0.1:8000/api/docs)
.venv/Scripts/python -m uvicorn app.main:app --reload --port 8000 --env-file ../.env
```

### 3. Create a user (there is no sign-up page)

Users are created only with this command (password prompted twice, hidden;
at least 12 characters, must not contain the username):

```bash
set -a; . ../.env; set +a            # load DATABASE_URL into this shell (Git Bash)
.venv/Scripts/python -m app.cli create-user --username priya --display-name "Priya Shah" --role MANAGER
.venv/Scripts/python -m app.cli set-password --username priya       # also signs them out everywhere
.venv/Scripts/python -m app.cli deactivate-user --username priya    # also signs them out everywhere
```

Roles: `VIEWER` (read only), `PLANNER` (edit data, generate rosters, edit
cells, acknowledge issues), `MANAGER` (everything, including resolving issues
and publishing). Then sign in at http://localhost:3000.

In a second terminal, start the frontend from the project root with `npm run dev`
(http://localhost:3000). Vite proxies `/api/*` to port 8000, so the browser talks
to one origin and no CORS setup is needed.

Check the connection: `GET /api/health/db` answers
`{"status":"ok","database":"reachable","schema_ready":true}`. Without a valid
`DATABASE_URL` the app still starts; `/api/health` works and data endpoints
answer `503` with the reason.

### Connection details and security

| Setting | Values |
|---|---|
| `sslmode` (in the URL) | `require` (default): encrypted, server certificate not verified. `verify-full`: encrypted and verified; download the project's SSL (CA) certificate from the Supabase dashboard's database settings and add `&sslrootcert=/path/to/supabase-ca.crt`. `disable`: only for a database on your own machine. |
| `BUSINESS_TIMEZONE` | Time zone for "today" on the dashboard. Default `Asia/Kolkata`. |

* **Why a direct PostgreSQL connection** instead of the Supabase API keys: roster
  generation (Phase 6) must save hundreds of cells in one all-or-nothing
  transaction, and the dashboard needs SQL aggregates. A direct connection
  supports both and returns exact PostgreSQL error codes, which the API turns
  into clear HTTP errors. The backend therefore holds one secret, `DATABASE_URL`,
  and does not need the `service_role` key.
* **Driver:** pg8000, pure Python (no compiled code). It uses unnamed prepared
  statements, which work with Supabase's transaction pooler.
* **Connections:** one per request, opened on first use and always closed. The
  Supabase pooler does the pooling, which suits serverless hosting.
* **Transactions:** every operation runs in one transaction (reads are `READ ONLY`)
  with a 15-second statement timeout. If anything fails, nothing is half-saved.
* **SQL injection:** values are always sent as bound parameters, never pasted
  into SQL text.

## Security: what is and is not implemented

Implemented and tested (`tests/test_auth.py`, plus live checks):
* **Sign-in with server-side sessions.** `POST /api/auth/login` checks the
  password (PBKDF2-HMAC-SHA256, 600,000 iterations, random salt, constant-time
  comparison; Python standard library only) and sets a random 256-bit token in
  an `HttpOnly`, `SameSite=Strict`, `Path=/api` cookie (`Secure` when
  `APP_ENV=production`). JavaScript cannot read it. The database stores only
  the token's SHA-256. Sessions expire after `SESSION_TTL_HOURS` (default 8);
  `POST /api/auth/logout` deletes the session on the server.
* **Brute-force protection per account:** 5 wrong passwords lock the account
  for 15 minutes. Unknown user, wrong password, locked and deactivated
  accounts all get the same `401 invalid_credentials` answer, with the same
  hashing work, so responses do not reveal which accounts exist.
* **Protected by default.** Every router except health and auth is mounted with
  the `authorize` dependency (`app/main.py`), so a new endpoint cannot be
  public by accident; a test calls every route without a session and expects 401.
* **Role-based authorization** (`app/auth/permissions.py`, enforced on the server):

  | Operation | VIEWER | PLANNER | MANAGER |
  |---|:-:|:-:|:-:|
  | Read anything (GET) | ✓ | ✓ | ✓ |
  | Create / edit / delete data, edit roster cells, re-validate | | ✓ | ✓ |
  | Generate a roster | | ✓ | ✓ |
  | Acknowledge a roster issue | | ✓ | ✓ |
  | Resolve or reopen an issue | | | ✓ |
  | Publish (also `force` with open conflicts) | | | ✓ |

  Not signed in: `401 not_authenticated`. Signed in without permission: `403 forbidden`.
* **CSRF protection:** besides the SameSite=Strict cookie, every non-GET request
  must carry `X-Requested-With: DataStraw` (the frontend client always sends
  it). Browsers cannot add that header cross-site without a CORS preflight,
  and this API allows none.
* **Audit attribution from the session:** who generated, edited, acknowledged
  or published a roster is the signed-in user; the request cannot set it.
* No user API: accounts and roles are managed only with `python -m app.cli`,
  so nobody can create users or raise their own role through the API.
* API docs (`/api/docs`, `/api/openapi.json`) are switched off when `APP_ENV=production`.
* Database credentials exist only in server environment variables; nothing
  secret is sent to the browser, logged, or included in error messages. The
  new tables have RLS enabled with no policies, like all others.
* Unknown request fields are rejected, and raw database errors are never returned.

Known limitations (not production-grade yet):
* No rate limiting by IP; lockout is per account, so password spraying across
  many accounts is only slowed by hashing cost. Put the API behind a rate
  limiter (e.g. at the edge) for public deployment. A locked account can also
  be locked repeatedly by someone who knows the username (denial of service).
* No multi-factor authentication, password reset by email, or self-service
  password change; an operator uses `app.cli set-password`.
* Sessions have an absolute lifetime only (no idle timeout) and no "sign out
  everywhere" button (deactivating or resetting a password does this).
* Roles are global: there is no per-pod or per-brand data restriction.
* `APP_ENV=production` must be set in production, or the cookie is sent
  without `Secure`. Unknown `APP_ENV` values are treated as production.
* The API connects as the database owner; a least-privilege database role is
  recommended. No security headers (CSP, HSTS) are set by the API; set them at
  the hosting layer.
* Not independently penetration-tested.

## Running the tests

```bash
.venv/Scripts/python -m pytest              # unit tests; integration tests are skipped
```

Integration tests run the real API and SQL against a **disposable** PostgreSQL
database with `supabase/migrations` and `supabase/seed.sql` applied. Each test
runs inside a transaction that is rolled back, so the data is never changed.

```bash
TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/postgres?sslmode=disable" \
  .venv/Scripts/python -m pytest
```

Any PostgreSQL 15+ works, e.g. `docker run -p 5432:5432 -e POSTGRES_PASSWORD=postgres postgres:17`,
then apply **every file in `supabase/migrations` in name order**, then the seed, with `psql`.
Most tests run as a test MANAGER by replacing only the session lookup (role
and CSRF checks still run); `tests/test_auth.py` signs in for real. Never point `TEST_DATABASE_URL` at
a production database: tests write data, even though they roll it back. The tests
remove `DATABASE_URL` from their environment, so they cannot reach the project
configured in your shell by accident.

## Frontend screens and the APIs they use

The React app loads its data through `src/api/` (typed client in `client.ts`,
API-to-screen adapters in `mappers.ts`, multi-step saves in `operations.ts`)
and calls relative `/api` URLs only: the Vite dev proxy (or the Vercel rewrite)
forwards them here. The browser never receives `DATABASE_URL` or any key.
`localStorage` (key `datastraw_ops_local_v2`) now holds only what has no API
yet: manual roster cell edits, roster status/version, coverage-rule toggles,
resolved conflicts, workspace settings and the activity log.

| Screen (component) | API | How the screen's fields map |
|---|---|---|
| Dashboard (`DashboardView`) | `GET /api/dashboard/summary` | Headcount, brand staffing models, pod distribution and process count come from the summary. Roster KPIs (working today, coverage %, trend, conflicts) are computed in the browser from the generated roster until the roster API exists (Phases 6–7). "Today" is the summary's `as_of`. |
| Employees (`EmployeesView`) | `/api/employees`, `/api/assignments`, `/api/weekly-off-rules` | `brand` = brand with most PRIMARY assignments; `processes` = all assigned processes; `backupForBrand` = first other brand with only BACKUP assignments; `prefOff` = PREFERRED rule day (else FIXED; "Not set" if none). Saving a new brand/processes creates PRIMARY assignments for the processes that brand runs and removes the PRIMARY ones on the previous brand; other brands are untouched. FIXED rules are never edited from the form. Calendar model is read-only (it follows the brand). |
| Brands (`BrandsView`) | `/api/brands`, `GET /api/brands/{id}` | Name, pod and category are saved. Calendar (most demanding active brand process), minimum staff (highest `min_staff`), staffing model and primary owner (most PRIMARY assignments) are derived and read-only. `slaTarget` has no column and shows "—". New brands start with no brand processes: there is no endpoint to add them yet. |
| Processes (`ProcessesView`) | `/api/processes` | Codes `RET`/`OM` display as `Retention`/`Order Mgmt`. `slaResponseTime` has no column ("—"). |
| Pods (`PodsView`) | `/api/pods` | `label` = `focus_area`; `targetHeadcount` has no column ("—"). |
| Assignments (`AssignmentsView`) | `/api/assignments` | Brand and backup dropdowns use the employee rules above; the Primary/Support toggle flips the roles of the employee's assignments on the shown brand. |
| Leave Management (`LeaveManagementView`) | `/api/leaves` | The form's month + day range becomes `start_date`/`end_date`; approve/reject is `PATCH status`. TRAINING, UNAVAILABLE and CANCELLED are displayed. Overlaps return 409 `overlap`. `coveredById` belongs to roster impact analysis (Phase 8). |
| Holidays (`HolidaysView`) | `/api/holidays` | Add and delete are saved. Which calendars close is a database rule (all but 365-day), so the per-calendar toggles are display-only; `region` has no column. |
| Coverage Rules (`CoverageRulesView`) | none yet | Engine rule toggles stay in `localStorage`. |
| Monthly Roster, Conflict Center, Reports | none yet | Generated in the browser from API data (Phases 6–9 move this to the backend). |
| Settings (`SettingsView`) | none | Workspace preferences stay in `localStorage`. "Reset Local Roster Data" clears only that; database records are untouched. |
| (no screen yet) | `/api/comp-offs` | Loaded and available in the app context and client; no screen exists for them yet. |

Frontend tests: `npm test` (unit and screen-render tests). With a backend
running on a **disposable** seeded database and a MANAGER user created there with
`app.cli create-user`, `API_INTEGRATION_URL=http://127.0.0.1:8000 API_INTEGRATION_USER=<user>
API_INTEGRATION_PASSWORD=<password> npm test` also runs the end-to-end tests (they sign in,
create records and delete them again).

## How it is deployed

`vercel.json` defines two Vercel Services: the Vite frontend (`web`) and this
API (`api`, entrypoint `app.main:app`). Requests to `/api/*` go to the API with
the path unchanged; everything else goes to the frontend. Set `DATABASE_URL`
(and optionally `BUSINESS_TIMEZONE`) in the Vercel project's environment
variables. Deployment has not been tested yet.
