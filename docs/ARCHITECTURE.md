# DevDesk — Initial Architecture

This document explains the Phase 1 foundation of **DevDesk** and the responsibilities of each component.

---

## 1. Monorepo Layout

DevDesk separates concerns into three top-level areas:

1. **`frontend/` (Next.js App Router + TypeScript + Tailwind + Shadcn UI)**
   - Owns the user interface, client-side routing, and API consumption.
   - Configured with `src/lib/env.ts` to read `NEXT_PUBLIC_API_URL`.
   - Uses a reusable `AppShell` (`src/components/layout/app-shell.tsx`) for consistent navigation across future modules (Projects, Issues, Knowledge AI, Documentation).

2. **`backend/` (FastAPI + SQLAlchemy 2.0 + Alembic)**
   - Owns business logic, validation, database access, and future AI/RAG orchestration.
   - Structured in layers:
     - `app/core/config.py`: Centralized, type-safe `pydantic-settings` configuration loaded from environment variables.
     - `app/db/base.py` & `app/db/session.py`: Async SQLAlchemy 2.0 engine (`asyncpg`), `AsyncSessionLocal` factory, `get_db` dependency, and `check_db_connection()` health probe.
     - `app/models/`: Declarative ORM models (currently exporting `Base` for Alembic; domain tables will be designed in the next phase).
     - `app/schemas/`: Pydantic request/response contracts (`HealthResponse`).
     - `app/api/v1/`: Versioned REST router (`/api/v1`) and endpoints (`health.py`).
     - `alembic/`: Async-aware database migration environment (`env.py`) reading `DATABASE_URL` dynamically from `Settings`.

3. **`infrastructure/` & Root Docker Configuration**
   - `docker-compose.yml` orchestrates `db`, `redis`, `backend`, and `frontend`.
   - `infrastructure/docker/init-pgvector.sql` automatically enables the `vector` extension when PostgreSQL initializes.

---

## 2. Docker Networking & Service Communication

All services in `docker-compose.yml` attach to a custom bridge network named `devdesk-network`.

- **Internal Service DNS:** Inside Docker, containers resolve each other by service name rather than `localhost`:
  - `backend` connects to PostgreSQL at `db:5432` and Redis at `redis:6379`.
- **Host-to-Container Ports:** Container ports (`3000`, `8000`, `5432`, `6379`) are mapped to the host machine so you can access the UI, Swagger docs, or connect local tools like pgAdmin 4.
  - PostgreSQL inside `devdesk-db` always listens on `5432`, while the host port is configurable via `POSTGRES_PORT` (e.g. `5433:5432` to avoid colliding with a native Windows PostgreSQL instance on `5432`).
- **Development Modes:**
  - *Hybrid Local Dev (recommended for coding):* Only `db` and `redis` run in Docker; FastAPI (`uvicorn --reload`) and Next.js (`npm run dev`) run directly on the host and connect via `localhost:${POSTGRES_PORT}` and `localhost:${REDIS_PORT}`.
  - *Full Docker Mode:* All four services run in containers and communicate over `devdesk-network`.
- **Browser-to-Backend:** Because Next.js client components run in the user's browser (on the host machine), `NEXT_PUBLIC_API_URL` points to `http://localhost:8000/api/v1`, not `http://backend:8000`.
- **Startup Ordering:** `backend` waits on `db` (`pg_isready`) and `redis` (`redis-cli ping`) health checks before starting, and `frontend` waits on `backend`'s `/api/v1/health` check.
