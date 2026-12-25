# Backend: FastAPI

Python API for the Smart Roster Management System. All routes live under `/api`.

## Layout

```
backend/
├── app/
│   ├── main.py          # FastAPI app (entrypoint `app.main:app`)
│   └── routers/         # one module per resource; each exposes `router`
├── tests/               # pytest suite
├── requirements.txt     # runtime deps (installed by Vercel)
├── requirements-dev.txt # local-only: uvicorn, pytest, httpx
└── .python-version      # Python version for Vercel
```

## Local development (Windows, Git Bash)

```bash
cd backend
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt

# Run the API on http://127.0.0.1:8000 (interactive docs: /api/docs)
.venv/Scripts/python -m uvicorn app.main:app --reload --port 8000

# Run tests
.venv/Scripts/python -m pytest
```

On macOS or Linux, use `.venv/bin/python` instead of `.venv/Scripts/python`.

In a second terminal, start the frontend from the project root with `npm run dev`
(http://localhost:3000). Vite proxies `/api/*` to port 8000, so the browser talks
to one origin and no CORS setup is needed.

## How it is deployed

`vercel.json` defines two Vercel Services: the Vite frontend (`web`) and this
API (`api`, entrypoint `app.main:app`). Requests to `/api/*` go to the API with
the path unchanged; everything else goes to the frontend.
