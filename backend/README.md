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

Implemented:
* Database credentials exist only in server environment variables; nothing
  secret is sent to the browser, logged, or included in error messages.
* The API offers specific operations only. There is no endpoint that runs
  arbitrary SQL or exposes tables generically.
* Unknown request fields are rejected, so clients cannot set server-managed
  columns such as `id`, `created_at` or `decided_at`.
* Raw database errors are never returned, because they can echo row data.

**Not implemented: authentication and authorization.** Every endpoint is open
to anyone who can reach the API. This is a **required future step before any
public deployment with real data**. Recommended approach: Supabase Auth in the
frontend, verification of the user's JWT in a FastAPI dependency, and roles
(operations manager / pod lead / read-only). Until then, run the API only
locally or in a private deployment with sample data.

Further hardening (future): connect as a dedicated database role with only the
privileges the API needs, instead of the `postgres` owner role.

## Endpoints

| Resource | Endpoints |
|---|---|
| Health | `GET /api/health` (process up) · `GET /api/health/db` (database reachable) |
| Employees | `GET/POST /api/employees` · `GET/PATCH/DELETE /api/employees/{id}` |
| Pods | `GET/POST /api/pods` · `GET/PATCH/DELETE /api/pods/{id}` |
| Brands | `GET/POST /api/brands` · `GET/PATCH/DELETE /api/brands/{id}` |
| Processes | `GET/POST /api/processes` · `GET/PATCH/DELETE /api/processes/{id}` |
| Employee assignments | `GET/POST /api/assignments` · `GET/PATCH/DELETE /api/assignments/{id}` |
| Weekly-off rules | `GET/POST /api/weekly-off-rules` · `GET/PATCH/DELETE /api/weekly-off-rules/{id}` |
| Leaves | `GET/POST /api/leaves` · `GET/PATCH/DELETE /api/leaves/{id}` |
| Public holidays | `GET/POST /api/holidays` · `GET/PATCH/DELETE /api/holidays/{id}` |
| Comp-offs | `GET/POST /api/comp-offs` · `GET/PATCH/DELETE /api/comp-offs/{id}` |
| Dashboard | `GET /api/dashboard/summary?as_of=YYYY-MM-DD` |

Conventions:
* **Lists** return `{"items": [...], "total": n, "limit": 100, "offset": 0}`;
  `limit` is at most 500. Each list has filters, e.g. `?pod_id=1&status=ACTIVE&q=mehta`.
* **PATCH** changes only the fields sent. `null` is accepted only for optional columns.
* **DELETE** returns `204 No Content`.

### Errors

Every error has the same shape:

```json
{"error": {"code": "duplicate", "message": "An employee with this email already exists.",
           "field": "email", "details": null}}
```

| HTTP | `code` | When |
|---|---|---|
| 404 | `not_found` | The id does not exist (or unknown route) |
| 409 | `duplicate` | Code, name, email, date… already used |
| 409 | `overlap` | Leave overlaps another pending/approved leave of the same person |
| 409 | `in_use` | Delete/move blocked by other records (PostgreSQL `23503` or `23001`) |
| 409 | `concurrent_update` | Two changes collided; retry |
| 422 | `validation_error` | Request body or parameters invalid (`details` lists each field) |
| 422 | `invalid_reference` | An id in the body points to a record that does not exist |
| 422 | `invalid_input` | A business rule failed (e.g. more FIXED offs than contracted) |
| 503 | `database_not_configured` / `database_unavailable` / `database_timeout` / `database_schema_missing` | Setup or connectivity problems |

Blocked deletes report `23503` on PostgreSQL ≤ 17 and `23001` on PostgreSQL 18+.
The API treats both the same way. It tells "you referenced a record that does
not exist" (422) apart from "this record is still in use" (409) by comparing
the table that holds the foreign key with the table the request wrote to.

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
then apply the migration and seed with `psql`. Never point `TEST_DATABASE_URL` at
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
running on a **disposable** seeded database, `API_INTEGRATION_URL=http://127.0.0.1:8000 npm test`
also runs the end-to-end tests, which create records and delete them again.

## How it is deployed

`vercel.json` defines two Vercel Services: the Vite frontend (`web`) and this
API (`api`, entrypoint `app.main:app`). Requests to `/api/*` go to the API with
the path unchanged; everything else goes to the frontend. Set `DATABASE_URL`
(and optionally `BUSINESS_TIMEZONE`) in the Vercel project's environment
variables. Deployment has not been tested yet.
