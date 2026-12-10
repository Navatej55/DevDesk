# DevDesk — AI-Powered Engineering Management Platform

DevDesk is a multi-tenant engineering project management and internal knowledge assistant platform combining issue/project tracking (inspired by Linear and Plane) with a planned Retrieval-Augmented Generation (RAG) pipeline over internal technical documentation.

> **Current Status:** Phases 1–3 Complete — Project foundation, authentication & multi-tenant workspaces, Projects, Issues (List & Kanban with sequential `KEY-N` numbering), Comments, and Workspace Dashboard are implemented and verified. Knowledge Base ingestion, RAG AI Assistant, and Analytics remain planned for upcoming phases.

---

## 1. Implemented vs. Planned Features

### Implemented (Phases 1–3)
- **Authentication & Security:** Email/password registration and login, Argon2id password hashing (`pwdlib`), short-lived JWT access tokens, `HttpOnly` refresh token cookies with single-use rotation, and Redis `jti` access-token blacklisting on logout.
- **Multi-Tenant Organizations & RBAC:** Workspace creation, switcher, member listing, role updates (`owner`, `admin`, `member`), member removal, workspace deletion, and token-based workspace invitations (supporting both existing users and invite-link registration).
- **Projects Directory (`/projects`):** Organization-scoped project creation, editing, immutable uppercase project keys (`^[A-Z][A-Z0-9]{1,9}$`), database-aggregated `issue_count` and `open_issue_count`, and restrictive deletion (blocks deletion when issues exist).
- **Issues & Kanban (`/projects/[projectId]`, `/issues`, `/issues/my`):**
  - Transactional per-project sequential numbering (`DEV-1`, `DEV-2`, ...) serialized via PostgreSQL `SELECT FOR UPDATE` + `UNIQUE(project_id, issue_number)`.
  - Project List view and 4-column Kanban board (`todo`, `in_progress`, `in_review`, `done`) with drag-and-drop, keyboard status selector, and optimistic rollback on failure.
  - Workspace-wide **All Issues** (`/issues`) and **My Issues** (`/issues/my`) views with URL-synced search, project/status/priority/type/assignee filters, sorting, and server-side pagination.
  - **Issue Detail (`/issues/[issueId]`):** Inline-editable title and description, properties panel (status, priority, type, active-member assignee, reporter, timestamps), and delete confirmation.
- **Comments:** Issue comments with create, author edit, author/owner/admin deletion/moderation, validation (1–10,000 non-whitespace characters), and pagination.
- **Workspace Dashboard (`/`):** Live workspace metrics (`Total Projects`, `Open Issues`, `Completed Issues`, `Assigned to Me`), status and priority breakdowns, project summaries, recently updated issues, pending invitations, and quick-action dialogs.

### Planned (Upcoming Phases)
- **Knowledge Base & Document Storage:** Document upload to Cloudflare R2 / S3-compatible storage and background chunking via Celery.
- **RAG & AI Assistant:** Document embeddings (`gemini-embedding-2`, 1536 dimensions in `pgvector` HNSW), hybrid retrieval, grounded Q&A with document citations, and retrieval evaluation (`Recall@K`).
- **Reports & Real-Time Updates:** Productivity analytics and WebSocket event streams. *(The `documents` and `document_chunks` database tables are scaffolded in the initial schema migration, while ingestion/RAG endpoints and UI are not yet implemented.)*

---

## 2. Technology Stack

- **Frontend:** Next.js 16 (App Router, Turbopack), React 19, TypeScript 5, Tailwind CSS v4, Shadcn UI (`@base-ui/react`), Lucide icons, TanStack Query v5, Zustand v5, React Hook Form + Zod v4, Sonner
- **Backend:** Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2.0 (async via `asyncpg`), Alembic, PyJWT, `pwdlib[argon2]`
- **Database & Infrastructure:** PostgreSQL 16 + `pgvector` (`vector(1536)` + HNSW index), Redis 7
- **DevOps:** Docker, Docker Compose
- **Testing & Quality:** Pytest + `pytest-asyncio` + `httpx` (against live PostgreSQL & Redis), TypeScript compiler (`tsc --noEmit`), ESLint (`eslint-config-next`), Postman API collection (`docs/postman/DevDesk_API.postman_collection.json`)

---

## 3. Architecture Overview

DevDesk uses a monorepo separating **Frontend (`frontend/`)**, **Backend (`backend/`)**, and **Infrastructure (`infrastructure/`)**:

- **Next.js (`frontend/`)** renders the SaaS UI, manages client-side auth/theme state in Zustand, caches server data with organization-scoped TanStack Query keys, and calls FastAPI over REST (`/api/v1`) with automatic refresh-cookie recovery.
- **FastAPI (`backend/`)** follows a strict `Endpoints → Services → Repositories → Models` layered architecture with async SQLAlchemy 2.0 sessions and Pydantic v2 validation.
- **PostgreSQL + pgvector (`db`)** stores relational workspace/project/issue/comment data as well as the `documents` and `document_chunks` tables prepared for vector search.
- **Redis (`redis`)** handles revoked JWT `jti` blacklisting and is prepared for upcoming Celery background job queues.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/UI_UX_GUIDELINES.md](docs/UI_UX_GUIDELINES.md) for detailed design documentation.

---

## 4. Project Directory Structure

```text
DevDesk/
├── backend/
│   ├── alembic/
│   │   ├── versions/
│   │   │   ├── 6e3f88ccbfb0_initial_schema.py
│   │   │   ├── a0cbd2803244_add_organization_invitations.py
│   │   │   ├── fc35baee1154_add_refresh_tokens.py
│   │   │   └── f7337b8e9869_add_issue_constraints_indexes_and_.py
│   │   ├── env.py
│   │   └── script.py.mako
│   ├── app/
│   │   ├── api/
│   │   │   ├── deps.py
│   │   │   └── v1/
│   │   │       ├── endpoints/
│   │   │       │   ├── auth.py
│   │   │       │   ├── comments.py
│   │   │       │   ├── health.py
│   │   │       │   ├── invitations.py
│   │   │       │   ├── issues.py
│   │   │       │   ├── orgs.py
│   │   │       │   └── projects.py
│   │   │       └── router.py
│   │   ├── core/                # config.py, redis.py, security.py
│   │   ├── db/                  # base.py, session.py
│   │   ├── models/              # user.py, organization.py, refresh_token.py, project.py, issue.py, document.py
│   │   ├── repositories/        # PostgreSQL data access modules
│   │   ├── schemas/             # Pydantic v2 contracts
│   │   ├── services/            # Business rules, RBAC, and transactions
│   │   └── main.py
│   ├── tests/
│   │   ├── test_auth.py
│   │   ├── test_comments.py
│   │   ├── test_health.py
│   │   ├── test_issues.py
│   │   └── test_projects.py
│   ├── alembic.ini
│   ├── Dockerfile
│   └── requirements.txt
├── docs/
│   ├── postman/
│   │   └── DevDesk_API.postman_collection.json
│   ├── ARCHITECTURE.md
│   └── UI_UX_GUIDELINES.md
├── frontend/
│   ├── src/
│   │   ├── app/                 # App Router pages (/, /login, /register, /invite/[token], /projects, /projects/[projectId], /issues, /issues/my, /issues/[issueId], /settings)
│   │   ├── components/          # auth/, dashboard/, issues/, layout/, projects/, providers/, ui/
│   │   ├── lib/                 # api/, api-client.ts, env.ts, query-keys.ts, utils.ts
│   │   ├── stores/              # auth-store.ts, theme-store.ts
│   │   └── types/               # api.ts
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
2. Create your root `.env` file from the template:
   ```powershell
   Copy-Item .env.example .env
   ```
3. Update `POSTGRES_PASSWORD` and `SECRET_KEY` in `.env` with local development values (do **not** wrap values in quotes).
4. *(Optional, if PostgreSQL is already installed natively on Windows on port `5432`)* Set `POSTGRES_PORT=5433` and update `DATABASE_URL` to use `:5433/` so Docker's PostgreSQL does not conflict with your local instance.
5. Start PostgreSQL (`pgvector`) and Redis, then apply database migrations (`alembic upgrade head` — see Section 8 and Section 10).

---

## 7. Environment Variable Configuration

All environment variables are documented in `.env.example` (and `frontend/.env.example`):

| Variable | Description | Required Now? |
| --- | --- | --- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` | PostgreSQL credentials, database name, and host port mapping | Yes |
| `DATABASE_URL` | Async SQLAlchemy connection string (`postgresql+asyncpg://...`) | Yes |
| `REDIS_URL`, `REDIS_PORT` | Redis connection string and host port mapping | Yes |
| `SECRET_KEY` | Backend JWT signing secret key | Yes |
| `ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS` | Token lifetimes (defaults: `15` min / `7` days) | Yes |
| `BACKEND_CORS_ORIGINS` | Allowed frontend origins (e.g. `["http://localhost:3000"]`) | Yes |
| `NEXT_PUBLIC_API_URL` | Public backend API base URL for Next.js (`http://localhost:8000/api/v1`) | Yes |
| `LLM_API_KEY`, `S3_*` | Gemini API & Cloudflare R2 / S3 credentials | Planned (Phase 4+) |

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

### Stopping Containers
```powershell
# Stop all containers (preserves PostgreSQL data volume)
docker compose down
```

> **Warning:** Avoid `docker compose down -v` unless you intentionally want to wipe your local database volume and re-apply all migrations.

---

## 9. Frontend Startup & Verification (Local without Docker)

```powershell
cd frontend
Copy-Item .env.example .env.local
npm install
npm run dev
```

The frontend runs at `http://localhost:3000`.

To run static verification checks from `frontend/`:

```powershell
npx tsc --noEmit
npm run lint
npm run build
```

---

## 10. Backend Startup, Migrations & Testing (Local without Docker)

1. Create and activate a Python virtual environment inside `backend/`:
   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```
   *(On macOS/Linux: `source .venv/bin/activate`)*
2. Install dependencies:
   ```powershell
   pip install -r requirements.txt
   ```
3. Apply Alembic migrations (requires `db` running):
   ```powershell
   .\.venv\Scripts\python.exe -m alembic upgrade head
   ```
4. Start the FastAPI server:
   ```powershell
   uvicorn app.main:app --reload --port 8000
   ```
5. Run the backend test suite (requires `db` and `redis` running):
   ```powershell
   .\.venv\Scripts\python.exe -m pytest -v
   ```
   *(Using `python -m pytest` avoids Windows Application Control blocks on `pytest.exe`.)*

---

## 11. API Documentation & Postman Collection

Once the backend is running on port `8000`:

- **Swagger UI:** `http://localhost:8000/docs`
- **ReDoc:** `http://localhost:8000/redoc`
- **Health Check:** `http://localhost:8000/api/v1/health`

To test endpoints in Postman:
1. Import [docs/postman/DevDesk_API.postman_collection.json](docs/postman/DevDesk_API.postman_collection.json).
2. Run **Authentication & Profile → Register User & Workspace** (or **Login**) to populate `access_token` and `org_id` automatically.
3. Run **Projects**, **Issues**, and **Comments** requests in order; collection test scripts capture `project_id`, `issue_id`, and `comment_id` and assert response status codes and payloads.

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
- **Port `5432` conflict / pgAdmin password error on Windows:** If a native Windows PostgreSQL service is already listening on `5432`, set `POSTGRES_PORT=5433` and `:5433/` in `DATABASE_URL` inside `.env`.
- **Frontend shows "Backend API unreachable":** Confirm FastAPI is running on port `8000` and `NEXT_PUBLIC_API_URL` matches `http://localhost:8000/api/v1`.
- **Health endpoint shows `database: disconnected`:** Ensure PostgreSQL is running (`docker compose up -d db`) and `DATABASE_URL` in `.env` uses `localhost` (with `POSTGRES_PORT`) when running FastAPI outside Docker, or `db:5432` when running inside Docker.
- **Tests fail with Redis/Postgres connection errors:** Confirm `docker compose up -d db redis` is running and `.env` matches your container ports.
