# ShiftNest – Smart Workforce Management

ShiftNest plans monthly rosters for a D2C operations team. It was built for the
**DataStraw** internship assessment.

Each person handles one or more brands, and each brand runs processes such as
Customer Support or Abandoned Cart Conversion. ShiftNest generates a month's
roster, then checks it against leave, holidays, weekly offs and minimum
staffing. It shows every gap with a suggested backup, and a manager decides
what to publish.

## Main features

- **Monthly roster engine** (Python, deterministic). Builds a draft with
  working days, weekly offs, leave, holidays and comp-offs, plus which
  brand-process each person covers each day.
- **Independent validator.** Re-checks any roster, including manual edits,
  and splits issues into HARD and SOFT.
- **Saved coverage.** Reports, the Dashboard and the Brands page read the
  coverage saved with the roster: who covers each brand-process each day,
  including backups. So they always agree with the validator and the
  Conflict Center.
- **Backup suggestions.** Every gap lists eligible trained backups. A gap can
  be filled in one click from the Conflict Center.
- **Manual edits.** Edited cells are locked and survive regeneration. Each
  change is re-validated and saved in a change history.
- **Publishing.** A roster with open HARD issues can't be published unless a
  manager forces it. Issues can be acknowledged or resolved with a note.
- **Screens.** Dashboard, monthly roster (filter by pod, brand or process),
  employees, brands, processes, pods, assignments, leave, holidays, Conflict
  Center, reports and settings.
- **Sign-in with three roles** (Viewer, Planner, Manager). All data is
  stored in PostgreSQL (Supabase).

## Technology

| Part | Stack |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS 4, Vitest |
| Backend | Python 3.11+, FastAPI, pg8000 (pure-Python PostgreSQL driver), pytest |
| Database | PostgreSQL 15+ on Supabase |
| Hosting (planned) | Vercel: one Vite service and one FastAPI service (`vercel.json`) |

## Architecture

```
Browser (React) ──/api──▶ FastAPI ──SQL──▶ PostgreSQL (Supabase)
                           │
                           ├─ app/scheduling/engine.py     builds the roster
                           └─ app/scheduling/validator.py  checks it
```

- The browser only talks to `/api` on the same origin. In development, Vite
  proxies `/api` to the backend. It never connects to the database and holds
  no keys.
- The backend is split into layers:
  - routers: HTTP and permission checks
  - services: business rules, one transaction each
  - repositories: SQL
  - scheduling: pure Python, no database
- Details: [backend/README.md](backend/README.md) and [supabase/README.md](supabase/README.md).

## Setup

### 1. Database (Supabase)

In the Supabase dashboard, open **SQL Editor** and run these files in order,
each in a new query:

1. `supabase/migrations/20261225120000_initial_schema.sql`
2. `supabase/migrations/20261226090000_auth.sql`
3. `supabase/seed.sql` (sample data)

**Table Editor** should then show 18 tables and 34 employees. All three files
are safe to run again. Every table has Row Level Security on and no policies,
so Supabase's public API can't read anything. Only the backend can.

### 2. Environment variables

Copy `.env.example` to `.env` in the project root. `.env` is gitignored, so
never commit it.

| Variable | Required | Meaning |
|---|---|---|
| `DATABASE_URL` | yes | Supabase **Transaction pooler** URI from the dashboard's **Connect** button: `postgresql://postgres.<project-ref>:<url-encoded-password>@<pooler-host>:6543/postgres?sslmode=require`. Wrap the value in single quotes. |
| `APP_ENV` | no | Leave empty locally. Use `production` on HTTPS hosting: secure cookies, no API docs. |
| `SESSION_TTL_HOURS` | no | Session length in hours. Default 8. |
| `BUSINESS_TIMEZONE` | no | Defines "today" on the dashboard. Default `Asia/Kolkata`. |

Supabase API keys (anon or service-role) are **not** used. Never give any
variable a `VITE_` prefix, because Vite sends those to the browser.

### 3. Install and run

```bash
# Frontend (project root)
npm install

# Backend
cd backend
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt   # macOS/Linux: .venv/bin/python

# Start the API on http://127.0.0.1:8000 (from backend/)
.venv/Scripts/python -m uvicorn app.main:app --reload --port 8000 --env-file ../.env

# In a second terminal, start the web app on http://localhost:3000 (project root)
npm run dev
```

Check the database connection at http://127.0.0.1:8000/api/health/db. It
should return `"database":"reachable"`.

### 4. Create the first MANAGER account

No users are seeded, and there is no sign-up page. From `backend/` (Git Bash):

```bash
set -a; . ../.env; set +a        # loads DATABASE_URL into this terminal
.venv/Scripts/python -m app.cli create-user --username yourname --display-name "Your Name" --role MANAGER
```

The command asks for the password twice and doesn't show it. It must be at
least 12 characters and must not contain the username. Two related commands:

- `set-password` changes a user's password.
- `deactivate-user` disables an account.

Both also end that user's sessions.

## Authentication and roles

Signing in creates a server-side session.

- The browser holds a random token in an `HttpOnly`, `SameSite=Strict` cookie.
  The database stores only a hash of the token.
- Passwords are hashed with PBKDF2-SHA256, 600,000 iterations.
- Five wrong passwords lock an account for 15 minutes.
- Every write must send the `X-Requested-With` header, which blocks
  cross-site request forgery.
- All API routes need a session, except health checks and login/logout.

| Role | Can do |
|---|---|
| Viewer | read everything |
| Planner | Viewer + edit data, generate rosters, edit cells, acknowledge issues |
| Manager | Planner + resolve issues, publish rosters |

## Sample data

`seed.sql` is fictional but follows the assessment's staffing patterns:

- **People and pods:** 34 employees in 5 pods. Each pod has a lead. Two people
  are serving notice.
- **Brands:** 25 brands, 20 single-resource and 5 multi-resource. Five people
  each own two brands.
- **Processes:** 5 processes (CS, ACC, NDR, RET, OM), giving 65 brand-process
  combinations across all three calendar types.
- **Assignments:** 68 primary and 85 backup.
- **Availability:** 38 weekly-off rules (6 fixed), 8 public holidays,
  12 leaves, 4 comp-offs.
- **Extra staffing rules:** 5 coverage requirements, for example "AuraFit CS
  needs 2 people at weekends".

## Testing

```bash
# Backend (from backend/). Integration tests need a DISPOSABLE PostgreSQL with
# both migrations and the seed applied. Never point this at Supabase.
TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/postgres?sslmode=disable" \
  .venv/Scripts/python -m pytest
# Without TEST_DATABASE_URL, only the unit tests run.

# Frontend (project root)
npm test             # unit and screen-render tests
npm run lint         # TypeScript type check
npm run build        # production build
```

## Deployment

`vercel.json` is set up for Vercel. It deploys the Vite app and the FastAPI
backend as two services, and routes `/api/*` to the backend.

1. In Vercel's project settings, set `DATABASE_URL` and `APP_ENV=production`.
2. Deploy.
3. Create users with the CLI against the same database.

**Not yet deployed or tested on Vercel.** Add per-IP rate limiting at the edge
before going public.

## Assumptions

- One shift per person per day. Statuses are W (work), WO (weekly off),
  L (leave), H (holiday) and CO (comp-off).
- A public holiday closes only brand-processes whose calendar excludes
  holidays. 365-day processes keep running.
- Only APPROVED leave and scheduled comp-offs block a day. Pending leave does not.
- A backup can cover a brand-process only if they have a BACKUP or PRIMARY
  assignment for it.
- Weekly offs are counted per Monday–Sunday week. Short weeks at the start or
  end of a month get a proportional share.

## Tell Us How You Think

**1. How did you model employees, brands, processes, pods, and their relationships?**

Everything is in PostgreSQL, linked with foreign keys. An employee belongs to
one pod, and each pod has a lead. A brand also belongs to a pod. Brands and
processes are joined by a `brand_processes` row, which means "this brand runs
this process". That row also holds the calendar, minimum staff and shift
hours. People are linked to those rows in `employee_assignments`, as PRIMARY
(regular work) or BACKUP (trained cover). So one person can own several
brands, and one brand can have several people.

**2. How does your system generate a roster and determine whether it satisfies the required constraints?**

The engine builds one month, day by day, and gives every person a status:
W, WO, L, H or CO. It applies the fixed facts first: approved leave,
scheduled comp-offs, fixed weekly offs and holidays. Then it places the
remaining weekly offs on the days where they hurt coverage least. A separate
validator checks the result from scratch, without trusting the engine. It
lists HARD issues, like a gap or someone working on approved leave, and SOFT
ones, like a backup being used.

**3. How did you handle the difference between single-resource brands and brands with multiple employees?**

The engine doesn't treat them as two separate cases. For each brand-process
and day, it counts how many assigned people are working and compares that
with the minimum. In a multi-person brand like NestCraft, two people share
CS, so their days off are spread out and one of them is usually there. In a
single-resource brand like GlowCraft, the owner's day off always leaves a
gap, so a trained BACKUP covers it. The roster then shows a soft
"backup cover" warning.

**4. What happens when an employee manages all processes for a brand but is unavailable on a required working day?**

Take DS-1002, who runs all of GlowCraft and has approved leave on 12–14
January. The engine marks those days as L, then looks for working backups
assigned to GlowCraft's processes. If one is free, they cover it, and the
validator adds a soft BACKUP_COVER note. If nobody is free, the day becomes
a HARD UNCOVERED_DAY issue with a list of suggested backups. The manager can
assign one from the Conflict Center or edit the cell directly.

**5. How does your system handle conflicting requirements or insufficient staffing?**

Hard rules always win. ShiftNest never schedules someone on approved leave or
a fixed weekly off just to fill a gap. When there aren't enough people, the
gap stays visible as a HARD issue instead of being hidden. For example,
GlowCraft CS needs two people on Republic Day, but only one is available, so
January shows one UNDERSTAFFED issue. A roster with open hard issues can't be
published unless a manager forces it, and that decision is logged.

**6. Which parts of the process did you automate, and which did you leave under human control? Why?**

Automated:

- drafting the month and placing weekly offs
- choosing backup cover
- re-checking every rule after each edit
- suggesting backups for each gap

People decide:

- approving leave
- editing cells
- acknowledging or resolving issues
- publishing
- asking someone to work a holiday

These decisions affect real people and often need context the system
doesn't have, such as a client agreeing to lower cover. Manual edits are
locked, kept when the roster is regenerated, and recorded in the change
history.

**7. If the company doubled its team and brand count, what would you change about your solution?**

Speed isn't the issue. A month for 34 people takes under a second, so 70
would still be fine. I'd do five things:

- Replace the day-by-day engine with an optimisation solver like OR-Tools,
  so it finds better weekly-off swaps.
- Scope data and roles by pod, so a pod lead only manages their own people.
- Run generation as a background job.
- Page the roster grid instead of loading every row at once.
- Add per-IP rate limiting on login.

**8. If you had one additional week to work on this, what would you improve first?**

First, I'd show each day's brand-process coverage in the roster grid. The
database already saves who covers what, but the grid only shows W, WO and L.
After that, I'd do three things:

- Add screens for coverage requirements, comp-offs and the impact-analysis
  API, which today exists only in the backend.
- Make the engine use shift times. They're stored but ignored.
- Add browser end-to-end tests. The UI is currently tested through rendered
  HTML and API tests.

## Assessment checklist

| Requirement | Status | Notes |
|---|---|---|
| 30+ employees | COMPLETE | 34 in the seed |
| Single- and multi-resource brands | COMPLETE | 20 single, 5 multi |
| Multiple processes and pods | COMPLETE | 5 processes, 5 pods, 65 brand-processes |
| Different working-day rules | COMPLETE | 365-day, daily except holidays, Mon–Sat except holidays (set per brand-process). The Brands form sets one calendar for all of a brand's processes. |
| Weekly offs | COMPLETE | 1–2 per week, FIXED or PREFERRED days |
| Holidays | COMPLETE | Closes only calendars that exclude holidays |
| Leaves | COMPLETE | Approved leave blocks the day; leave screen with approve/reject |
| Comp-offs | PARTIAL | Scheduled comp-offs are respected and have an API. There's no screen, and working a holiday doesn't create a comp-off automatically. |
| Monthly roster generation | COMPLETE | Backend works for any month. The UI month picker covers Nov 2026–Jan 2027. |
| Minimum coverage requirements | COMPLETE | Per brand-process minimum plus weekday/date overrides. Overrides have an API but no screen. The old "Coverage Rules" toggles are browser-only and don't affect the engine. |
| Hard and soft constraints | COMPLETE | 5 hard and 3 soft issue types. Shift-time overlaps are not checked. |
| Conflict detection | COMPLETE | Validator runs after generation, after every edit and when a draft loads |
| Company, pod, brand, process, employee views | COMPLETE | All screens exist and the roster filters by pod, brand and process. Brand coverage comes from the roster's saved daily coverage, including backup cover. People who own two brands count for both. |
| Manual editing and validation | COMPLETE | Locked cells, kept on regeneration, re-validated, audit history |
| Employee availability changes | PARTIAL | A leave change re-validates the saved draft and flags clashes. Regenerating is a manual click. The impact-analysis API has no screen. |
| Backup recommendations | COMPLETE | Every gap lists eligible backups; one-click assign |
| Database persistence | COMPLETE | Rosters, entries, coverage, issues and change history in PostgreSQL. UI preferences and the activity feed stay in the browser. |
| Authentication and roles | COMPLETE | Sessions, three roles, every route protected by default |

## Known limitations

- **Scheduling:**
  - The engine is greedy, not optimal, so it may miss a better swap.
  - It never schedules anyone on a public holiday.
  - It ignores shift times.
  - Acknowledged issues don't carry over to a newly generated version.
- **Screens:** the month picker covers only three months. Coverage overrides,
  comp-offs and impact analysis have no screens.
- **Coverage numbers use today's rules.** A roster's coverage is worked out
  with the current coverage rules. If a rule changes after a roster is
  published, its coverage numbers change too. Its saved issues stay as they
  were when it was published.
- **Security:**
  - No per-IP rate limiting or two-factor login, and no self-service password
    reset.
  - Roles apply to all data; there's no per-pod access.
  - The API connects as the database owner.
- **Development server:** `npm run dev` listens on all network interfaces
  (`--host=0.0.0.0`). Use it only on a trusted network.
- **Not yet done:** a production deployment and a penetration test.
