# ShiftNest – Smart Workforce Management

A smart roster management system that helps operations teams plan monthly employee schedules, manage brand and process assignments, and identify staffing conflicts before publishing a roster.

- **Live Application:** [Open ShiftNest](https://shiftnest-smart-roster.vercel.app/)
- **Backend API:** [Open Backend API](https://shiftnest-api.onrender.com)
- **GitHub Repository:** [View GitHub](https://github.com/TaabishShaikh07/shiftnest-smart-roster)
- **LinkedIn:** [My LinkedIn Profile](https://www.linkedin.com/in/taabish-s-71715a351/)

---

## 1. About the Project

Managing employee schedules becomes difficult when a company works with multiple brands, processes, and operational teams.

Different brands have different working days. Some operate every day, including Sundays and public holidays, while others remain closed on certain days. Employees may also work across multiple brands or processes.

A small scheduling mistake can leave a brand without enough employees to handle its operations.

**ShiftNest** was built to make this process easier.

It allows an operations manager to manage employees, brands, processes, operational pods, assignments, leaves, holidays, and monthly rosters from one place.

The main focus of this project is not just displaying a calendar. It is to generate schedules, check coverage, identify conflicts, and help managers make better scheduling decisions.

## 2. Key Features

### Team and Resource Management

- Manage 34 employees across 5 operational pods.
- Manage 25 fictional D2C brands.
- Organize employees under different pod leads.
- Assign employees to multiple brands and processes.
- Support both primary and backup assignments.
- View employee and brand assignments.

### Brand and Process Management

The application supports five operational processes:

- Customer Support (CS)
- Abandoned Cart Conversion (ACC)
- Non-Delivery Report Management (NDR)
- Retention & Win-back
- Order Management

Other capabilities include:

- Different operating calendars for different brand-process combinations.
- Single-resource and multi-resource brand support.
- Minimum staffing requirements.
- Multiple employees assigned to different or overlapping processes.

### Monthly Roster Management

- Select a month and generate a monthly roster.
- View working days, weekly offs, leaves, and holidays.
- Generate schedules using employee assignments and availability.
- Review staffing coverage across brands and processes.
- Regenerate a draft roster when required.

### Conflict Detection and Validation

- Identify uncovered days and insufficient staffing.
- Detect scheduling issues related to employee availability.
- Separate hard constraints from soft preferences.
- Validate roster changes.
- Display unresolved conflicts before publishing.

### Leave and Availability Management

- Manage planned and approved leaves.
- Account for scheduled comp-offs.
- Consider employee weekly-off preferences and rules.
- Revalidate saved draft rosters when relevant availability changes.

### Different Roster Views

The application provides different ways to understand the roster:

- Company-wide view
- Pod-wise employee and schedule views
- Brand-wise assignments and coverage
- Process-wise staffing information
- Employee-wise schedule information

### Additional Features

- Dashboard with roster summaries.
- Conflict Center for reviewing scheduling issues.
- Reports for staffing and brand coverage.
- Backup resource recommendations.
- CSV export support.
- Role-based access for different users.

---

## 3. Sample Dataset

The application uses fictional sample data to represent a realistic operations company.

| Data | Sample Size |
|---|---:|
| Employees | 34 |
| Operational Pods | 5 |
| Brands | 25 |
| Processes | 5 |
| Primary Assignments | 68 |
| Backup Assignments | 85 |
| Weekly-off Rules | 38 |
| Public Holidays | 8 |
| Leave Records | 12 |
| Comp-off Records | 4 |

### Brand Distribution

The dataset includes both single-resource and multi-resource brands.

- **20 single-resource brands:** One dedicated primary employee handles the processes assigned to that brand.
- **5 multi-resource brands:** Multiple employees are assigned to the brand, sometimes handling different processes or sharing process responsibilities.

Some employees are also assigned to multiple brands.

This dataset helps demonstrate how the application handles different staffing structures without assuming that every brand has the same number of employees.

---

## 4. Technology Stack

| Area | Technology |
|---|---|
| Frontend | React 19, TypeScript |
| Build Tool | Vite 8 |
| Styling | Tailwind CSS 4 |
| Frontend Testing | Vitest |
| Backend | Python, FastAPI |
| Database | PostgreSQL |
| Database Hosting | Supabase |
| Backend Hosting | Render |
| Frontend Hosting | Vercel |
| Backend Testing | Pytest |

### Why This Stack?

I chose React and TypeScript for building a structured and maintainable frontend.

FastAPI was used for backend APIs and scheduling-related logic. PostgreSQL provides a relational database structure that works well for managing employees, brands, processes, assignments, and roster records.

The application is deployed using Vercel, Render, and Supabase.

---

## 5. Application Architecture

The application follows a frontend-backend-database architecture.

```text
                 User
                  |
                  v
         React + TypeScript
              (Vercel)
                  |
                  v
                 /api
                  |
                  v
           FastAPI Backend
               (Render)
                  |
          -------------------
          |                 |
          v                 v
     Scheduling         Validation
       Engine              Logic
          |                 |
          -------------------
                  |
                  v
           PostgreSQL DB
              (Supabase)
```

### How It Works

1. The user interacts with the React frontend.
2. The frontend sends API requests to the FastAPI backend.
3. The backend processes the request and applies the relevant business and scheduling logic.
4. The backend reads or updates the PostgreSQL database.
5. The result is returned to the frontend and displayed to the user.

The backend is responsible for the important scheduling and validation logic rather than relying only on frontend calculations.

---

## 6. How the Scheduling System Works

The roster generation process considers multiple factors before preparing a monthly schedule.

These include:

- Employee assignments.
- Brand and process operating calendars.
- Weekly-off rules.
- Public holidays.
- Approved leaves.
- Scheduled comp-offs.
- Minimum staffing requirements.
- Employee availability.

The scheduling engine prepares a draft roster, and a separate validation process checks the resulting schedule.

The validator identifies issues such as uncovered days and insufficient staffing.

### Hard Constraints and Soft Preferences

The system distinguishes between two types of scheduling requirements:

- **Hard constraints:** Requirements that must be satisfied, such as required brand coverage.
- **Soft constraints:** Preferences that should be followed where possible, such as an employee's preferred weekly-off day.

Required coverage takes priority over employee preferences.

When all requirements cannot be satisfied, the system flags the issue instead of silently treating the roster as valid.

### Saved Coverage

The backend also stores daily coverage information for generated rosters.

This helps the application review actual saved coverage and identify where a brand or process may need additional staffing.

### Operating Calendars and Holiday Handling

The application supports different calendar types:

- 365-day operations.
- Daily operations with public holidays off.
- Sundays and public holidays off.

However, supporting a 365-day operating calendar does not mean the current engine automatically schedules employees to work on public holidays.

The current scheduling engine does not automatically assign employees to work on public holidays. This is a known limitation and an area for future improvement.

---

## 7. Tell Us How You Think

### Q1. How did you model employees, brands, processes, pods, and their relationships?

I used a relational database structure because these entities are connected to each other.

- An employee belongs to an operational pod.
- Each pod has a pod lead.
- A brand belongs to a pod.
- A brand can have multiple processes.
- Employees can be assigned to one or more brands and processes.
- Employee assignments have roles such as PRIMARY and BACKUP.

The relationship between brands and processes is maintained through brand-process records. Employee assignments connect employees with the brands and processes they are responsible for.

This structure supports both single-resource and multi-resource brands without requiring a separate data model for each type.

### Q2. How does your system generate a roster and determine whether it satisfies the required constraints?

The system uses a deterministic scheduling approach.

When a manager generates a roster, the scheduling engine considers employee assignments, operating calendars, weekly offs, public holidays, approved leaves, scheduled comp-offs, and minimum coverage requirements.

After generating the roster, a separate validator checks the schedule for coverage gaps and other scheduling issues.

Hard constraints and soft preferences are handled separately. Required coverage takes priority over preferences.

The system also stores daily coverage information so that coverage can be reviewed after the roster is generated.

### Q3. How did you handle the difference between single-resource brands and brands with multiple employees?

I handled both using the same assignment and coverage structure.

For a single-resource brand, one primary employee may handle all the processes assigned to that brand.

For a multi-resource brand, different employees can handle different processes. Multiple employees can also be assigned to the same process when additional staffing is required.

The system checks coverage using all relevant primary assignments instead of assuming that an employee can belong to only one brand.

Backup assignments are also supported to help identify alternative resources when the primary employee is unavailable.

### Q4. What happens when an employee manages all processes for a brand but is unavailable on a required working day?

The system checks whether another assigned resource can provide the required coverage.

If an eligible backup is available, the system can use backup coverage as part of its scheduling and coverage calculations.

If no suitable resource is available, the validator flags the uncovered day as a conflict.

For example, if one employee is the only primary resource for a brand and takes approved leave on a required working day, the system should not treat that day as fully covered without another eligible resource.

The manager can then review the conflict and decide how to resolve it.

### Q5. How does your system handle conflicting requirements or insufficient staffing?

The system uses a separate validation process to identify scheduling issues.

It distinguishes between hard and soft constraints.

For example, if a brand requires coverage on a particular day but no assigned employee is available, the system flags the coverage gap.

The Conflict Center helps the operations manager review unresolved issues.

Publishing is restricted when unresolved hard conflicts exist, unless a manager explicitly uses the available force-publish option.

The intention is to make scheduling problems visible instead of hiding them behind a generated calendar.

### Q6. Which parts of the process did you automate, and which did you leave under human control? Why?

I automated the repetitive parts of roster planning, including:

- Monthly roster generation.
- Weekly-off planning.
- Applying operating calendars and availability rules.
- Coverage calculations.
- Conflict validation.
- Backup resource recommendations.
- Revalidation of saved draft rosters after relevant changes.

I kept important operational decisions under human control.

For example, managers remain responsible for approving leaves, making manual changes, reviewing conflicts, resolving issues, and publishing the final roster.

I chose this approach because scheduling can be automated, but real operational decisions may require business context that the system cannot always understand.

### Q7. If the company doubled its team and brand count, what would you change about your solution?

I would first focus on keeping the scheduling engine efficient as the number of employees, brands, and processes increases.

Some improvements would include:

- Optimizing database queries and indexes.
- Using background jobs for larger roster-generation tasks.
- Improving pagination and filtering for large datasets.
- Adding more detailed coverage and scheduling reports.
- Introducing more flexible role-based permissions.
- Improving the scheduling algorithm for complex staffing requirements.

For more advanced scheduling problems, I would also consider an optimization solver such as Google OR-Tools.

These changes would help the application handle larger teams without making the scheduling process unnecessarily slow.

### Q8. If you had one additional week to work on this, what would you improve first?

I would focus first on improving the visibility and accuracy of scheduling information.

My priorities would be:

1. Show brand-process coverage directly inside the monthly roster grid.
2. Improve shift-time validation so overlapping or incompatible shifts can be detected.
3. Add dedicated screens for minimum coverage overrides and comp-off management.
4. Improve the impact analysis screen so managers can understand how an employee's leave affects different brands.
5. Add browser-based end-to-end tests for important workflows.

These improvements would make the application more useful for day-to-day operations and help managers understand scheduling decisions more easily.

---

## 8. Important Assumptions and Scheduling Rules

The assessment does not provide every operational detail, so the following assumptions are used:

- Each employee is scheduled for a maximum of one shift per day.
- A brand's operating calendar is different from an employee's individual availability.
- Approved leaves and scheduled comp-offs are considered during roster generation.
- A 365-day process can operate on Sundays and public holidays as a business requirement.
- A daily process with public holidays off does not require coverage on those holidays.
- A Sunday-and-holiday-off process does not require coverage on Sundays or public holidays.
- Weekly offs are considered across the Monday-to-Sunday week.
- Partial weeks are handled proportionally.
- Backup resources can contribute to coverage when the relevant assignment and scheduling conditions allow it.

These assumptions are documented so that the scheduling behaviour is easier to understand.

---

## 9. Current Limitations

The application covers the main roster-management workflow, but some areas can be improved further.

| Area | Current Limitation |
|---|---|
| Scheduling Algorithm | Uses a greedy scheduling approach rather than a full optimization solver. |
| Shift Timing | Shift-time overlaps are not fully validated. |
| Holiday Work | The engine does not automatically schedule employees to work on public holidays. |
| Comp-off Creation | Scheduled comp-offs are respected, but working on a holiday does not automatically create a comp-off. |
| Coverage Configuration | Some coverage override and comp-off operations do not yet have dedicated frontend screens. |
| Coverage Rules UI | The older Coverage Rules toggles are browser-side only and do not directly change the backend scheduling engine. Actual coverage requirements are managed through backend configuration. |
| Availability Changes | Draft rosters can be revalidated, but full automatic roster regeneration is not implemented. |
| Roster Grid | Backup coverage details are not fully visible at the brand-process level in the grid. |
| Rule Changes | Coverage calculations use current rules, so changing rules after publishing can affect displayed coverage while previously saved issues may not automatically reflect the same change. |
| Acknowledged Issues | Acknowledged issues are not automatically carried forward to a newly generated roster version. |
| SLA Configuration | SLA values are not configured for the sample brands and processes, so the SLA coverage report should not be interpreted as proof of configured SLA compliance. |
| Security | Additional improvements such as two-factor authentication, password reset, and penetration testing are still needed. |

I have included these limitations because a roster should not be considered fully reliable just because it can be generated. It is important to understand what the system currently supports and what still needs improvement.

---

## 10. Local Setup

### Requirements

- Node.js
- npm
- Python 3.11+
- PostgreSQL database
- Git

### Clone the Repository

```bash
git clone https://github.com/TaabishShaikh07/shiftnest-smart-roster.git

cd shiftnest-smart-roster
```

### Frontend Setup

```bash
npm install
npm run dev
```

### Backend Setup

Create a Python virtual environment.

**Windows:**

```bash
python -m venv .venv
.venv\Scripts\activate
```

Install dependencies:

```bash
pip install -r requirements-dev.txt
```

Configure the backend environment variables using the provided `.env.example` file.

The backend requires a PostgreSQL connection string. Use your own development database credentials and never commit real secrets to GitHub.

Run the backend:

```bash
uvicorn backend.app.main:app --reload --port 8000
```

The exact commands may depend on the project environment and installed dependencies.

### Database Setup

The project includes Supabase SQL migrations and seed data.

Apply the migrations in order:

```text
supabase/migrations/20261225120000_initial_schema.sql
supabase/migrations/20261226090000_auth.sql
supabase/seed.sql
```

The seed file creates the sample operational dataset.

---

## 11. Environment Variables

Create a `.env` file using `.env.example` as a reference.

Important backend variables include:

| Variable | Purpose |
|---|---|
| DATABASE_URL | PostgreSQL database connection |
| APP_ENV | Application environment |
| SESSION_TTL_HOURS | Session lifetime |
| BUSINESS_TIMEZONE | Business timezone, default Asia/Kolkata |

Do not upload your actual `.env` file, database password, or private credentials to GitHub.

---

## 12. Authentication and Security

The application includes session-based authentication and role-based access.

The available roles are:

- **Viewer:** Can view roster information.
- **Planner:** Can work with roster planning.
- **Manager:** Has management-level permissions.

Authentication uses an HttpOnly session cookie. Session tokens are stored as hashes in the database.

The backend also includes password hashing, login-attempt protection, and request validation.

These measures help protect the application's operational data and restrict access to authorized users.

---

## 13. Testing

The project includes frontend and backend tests.

### Frontend

```bash
npm test
npm run lint
npm run build
```

### Backend

```bash
pytest
```

Backend integration tests require a disposable PostgreSQL test database configured through `TEST_DATABASE_URL`.

Testing helps verify scheduling logic, API behaviour, and important application workflows.

---

## 14. Deployment

The application is deployed using three services:

| Component | Platform |
|---|---|
| Frontend | Vercel |
| Backend API | Render |
| Database | Supabase PostgreSQL |

**Frontend:**
https://shiftnest-smart-roster.vercel.app/

**Backend Health Check:**
https://shiftnest-api.onrender.com/api/health

The frontend communicates with the backend through the configured API rewrite.

The backend uses environment variables for database connectivity and application configuration.

**Note:** The Render free service may sleep after inactivity. The first request after a period of inactivity can take longer while the backend starts.

---

## 15. Future Improvements

Some improvements I would like to add in future versions are:

- More advanced scheduling using an optimization solver.
- Better handling of shift overlaps and working hours.
- Automatic roster regeneration after important availability changes.
- More detailed brand-process coverage inside the roster grid.
- Improved backup resource selection.
- Dedicated screens for coverage overrides and comp-off management.
- Roster approval workflows for pod leads.
- Notifications when a published roster changes.
- Better SLA configuration and reporting.
- More automated end-to-end testing.

---

## 16. Approach Note

I approached this problem by first understanding how employees, brands, processes, and operational pods are connected. I then built a roster-management system with a Python scheduling engine, a separate validation layer, and a PostgreSQL database to manage operational data. My main priority was to make scheduling conflicts and coverage gaps visible to managers rather than simply generating a calendar.

---

## 17. Final Note

ShiftNest was built as a solution to a practical workforce scheduling problem.

The goal was to create a system that helps operations managers understand staffing requirements, prepare monthly rosters, identify coverage problems, and make informed decisions.

I focused on building a working application with realistic sample data, backend scheduling logic, validation, and deployment, while documenting the areas that can be improved further.

**Thank you for reviewing ShiftNest.**
