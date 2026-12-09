# DevDesk — AI-Powered Engineering Management Platform

DevDesk is a multi-tenant engineering project management and internal knowledge assistant platform combining issue/project tracking with a Retrieval-Augmented Generation (RAG) pipeline over internal technical documentation.

> **Current Status:** Phase 1 — Initial Project Foundation (Monorepo, Next.js shell, FastAPI + SQLAlchemy 2.0 + Alembic + pgvector foundation, Docker Compose, and environment templates).

---

## 1. Project Overview

Development teams will use DevDesk to:

- Manage organizations, workspaces, software projects, tasks, and bugs.
- Collaborate via comments and real-time updates.
- Upload and index technical documentation.
- Ask AI questions about internal architecture and receive grounded answers with document citations.
- Generate AI-assisted bug reports and task summaries.

---

## 2. Technology Stack

- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS v4, Shadcn UI
- **Backend:** Python, FastAPI, Pydantic v2, SQLAlchemy 2.0 (async), Alembic
- **Database & Infrastructure:** PostgreSQL 16 + `pgvector`, Redis 7
- **DevOps:** Docker, Docker Compose
- **Testing:** Pytest (backend), Next.js ESLint & TypeScript compiler (frontend)

*(Additional libraries such as TanStack Query, Zustand, React Hook Form, Zod, Celery, R2/S3 SDKs, and LLM/RAG clients will be introduced incrementally in their respective phases.)*

---

## 3. Architecture Overview

DevDesk uses a clean monorepo separating **Frontend (`frontend/`)**, **Backend (`backend/`)**, and **Infrastructure (`infrastructure/`)**:

- **Next.js (`frontend/`)** serves the SaaS UI and communicates with the FastAPI backend over REST (`/api/v1`).
- **FastAPI (`backend/`)** exposes versioned REST endpoints, validates payloads with Pydantic, and manages async database sessions via SQLAlchemy 2.0.
- **PostgreSQL + pgvector (`db`)** stores relational data and vector embeddings for semantic search.
- **Redis (`redis`)** will power caching, Celery background job queues, and WebSocket pub/sub in upcoming phases.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for a detailed architectural breakdown.

---

## 4. Project Directory Structure

```text
DevDesk/
├── backend/
│   ├── alembic/
│   │   ├── versions/
│   │   ├── env.py
│   │   └── script.py.mako
│   ├── app/
│   │   ├── api/
│   │   │   └── v1/
│   │   │       ├── endpoints/
│   │   │       │   └── health.py
│   │   │       └── router.py
│   │   ├── core/
│   │   │   └── config.py
│   │   ├── db/
│   │   │   ├── base.py
│   │   │   └── session.py
│   │   ├── models/
│   │   ├── schemas/
│   │   │   └── health.py
│   │   └── main.py
│   ├── tests/
│   │   └── test_health.py
│   ├── alembic.ini
│   ├── Dockerfile
│   └── requirements.txt
├── docs/
│   └── ARCHITECTURE.md
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   ├── components/
│   │   └── lib/
│   ├── .env.example
│   ├── Dockerfile
│   └── package.json
├── infrastructure/
│   └── docker/
│       └── init-pgvector.sql
├── .env.example
├── .gitignore
├── docker-compose.yml
└── README.md
```

---

## 5. Prerequisites

- **Node.js** 20+ and **npm**
- **Python** 3.12+ (recommended for full prebuilt wheel compatibility with `asyncpg` and `pydantic-core`)
- **Docker Desktop** (for running PostgreSQL + pgvector, Redis, and containerized services)
- **Git**

---

## 6. Local Setup Instructions

1. Clone the repository and enter the project directory:
   ```bash
   cd DevDesk
   ```
2. Create your local `.env` file from the template:
   ```bash
   cp .env.example .env
   ```
   *(On Windows PowerShell: `Copy-Item .env.example .env`)*
3. Update `POSTGRES_PASSWORD` and `SECRET_KEY` in `.env` with local development values (do **not** wrap values in quotes).
4. *(Optional, if PostgreSQL is already installed natively on Windows on port `5432`)* Set `POSTGRES_PORT=5433` and update `DATABASE_URL` to use `:5433/` so Docker's PostgreSQL does not conflict with your local instance.

---

## 7. Environment Variable Configuration

All environment variables are documented in `.env.example`:

| Variable | Description | Required Now? |
| --- | --- | --- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | PostgreSQL credentials and database name | Yes |
| `DATABASE_URL` | Async SQLAlchemy connection string (`postgresql+asyncpg://...`) | Yes |
| `REDIS_URL` | Redis connection string | Yes (for Docker/later phases) |
| `SECRET_KEY` | Backend cryptographic secret key | Yes |
| `BACKEND_CORS_ORIGINS` | Allowed frontend origins (e.g. `["http://localhost:3000"]`) | Yes |
| `NEXT_PUBLIC_API_URL` | Public backend API base URL for Next.js | Yes |
| `LLM_API_KEY`, `S3_*` | LLM provider & Cloudflare R2 credentials | Later phases |

Never commit `.env` or `.env.local` to Git.

---

## 8. Docker & Development Workflow Commands

### Hybrid Local Dev (Recommended for daily coding)
Run **PostgreSQL + Redis in Docker**, and run **Backend + Frontend natively** for instant hot-reload:

```powershell
docker compose up -d db redis
```

If `frontend` and `backend` were previously running in Docker, stop them first:

```powershell
docker compose stop frontend backend
docker compose rm -f frontend backend
```

### Full Docker Mode
Start the entire stack (PostgreSQL + pgvector, Redis, Backend, Frontend):

```powershell
docker compose up -d --build
```

- Use `docker compose up -d` (without `--build`) when you only changed `.env` runtime values or `docker-compose.yml`.
- Use `docker compose up -d --build` when you changed application code, dependencies (`requirements.txt`, `package.json`), `Dockerfile`s, or `NEXT_PUBLIC_*` variables.

### Stopping & Resetting
```powershell
# Stop all containers (keeps database data)
docker compose down

# Stop containers and wipe database volumes (destructive; resets Postgres password/data)
docker compose down -v
```

---

## 9. Frontend Startup Instructions (Local without Docker)

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

The frontend will be available at `http://localhost:3000`.

---

## 10. Backend Startup Instructions (Local without Docker)

1. Create and activate a Python virtual environment inside `backend/`:
   ```bash
   cd backend
   python -m venv .venv
   ```
   Activate on Windows PowerShell:
   ```powershell
   .\.venv\Scripts\Activate.ps1
   ```
   Activate on macOS/Linux:
   ```bash
   source .venv/bin/activate
   ```
2. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
3. Start the FastAPI server:
   ```bash
   uvicorn app.main:app --reload --port 8000
   ```
4. Run tests:
   ```powershell
   .\.venv\Scripts\python.exe -m pytest -v
   ```
   *(Using `python -m pytest` avoids Windows Application Control blocks on `pytest.exe`.)*

---

## 11. API Documentation Access

Once the backend is running on port `8000`:

- **Swagger UI:** `http://localhost:8000/docs`
- **ReDoc:** `http://localhost:8000/redoc`
- **Health Check:** `http://localhost:8000/api/v1/health`

---

## 12. Inspecting the Database with pgAdmin 4

1. Ensure `devdesk-db` is running (`docker compose ps`).
2. Open **pgAdmin 4** → right-click **Servers** → **Register** → **Server...**
3. **General tab:** Name = `DevDesk Local`
4. **Connection tab:**
   - **Host name/address:** `localhost`
   - **Port:** `5433` *(or your `POSTGRES_PORT` in `.env`)*
   - **Maintenance database:** `devdesk`
   - **Username:** `devdesk`
   - **Password:** your `POSTGRES_PASSWORD` from `.env`
5. Browse tables at: `Servers → DevDesk Local → Databases → devdesk → Schemas → public → Tables`.
6. Verify `pgvector` in the **Query Tool**:
   ```sql
   SELECT * FROM pg_extension WHERE extname = 'vector';
   ```

---

## 13. Troubleshooting

- **`docker` command not found:** Install Docker Desktop and ensure it is running and added to your system `PATH`.
- **Port `5432` conflict / pgAdmin password error on Windows:** If a native Windows PostgreSQL service is already listening on `5432`, set `POSTGRES_PORT=5433` and `:5433/` in `DATABASE_URL` inside `.env`. Note that changing `POSTGRES_PASSWORD` in `.env` after the volume is created requires `docker compose down -v` and `docker compose up -d db redis` (when no data needs to be preserved).
- **Frontend shows "Backend API unreachable":** Confirm FastAPI is running on port `8000` and `NEXT_PUBLIC_API_URL` matches `http://localhost:8000/api/v1`.
- **Health endpoint shows `database: disconnected`:** Ensure PostgreSQL is running (`docker compose up -d db`) and `DATABASE_URL` in `.env` uses `localhost` (with `POSTGRES_PORT`) when running FastAPI outside Docker, or `db:5432` when running inside Docker.
- **Python package build errors on very new Python versions (e.g. 3.15):** Use Python 3.12 or 3.13 for your local `.venv`, or run the backend inside Docker (`python:3.12-slim`).
