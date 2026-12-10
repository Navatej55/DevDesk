# DevDesk — System Architecture

This document explains the implemented architecture of **DevDesk** (Phases 1–3) and how its frontend, backend, database, and infrastructure components interact.

---

## 1. Monorepo Layout & Component Responsibilities

### 1. `frontend/` (Next.js 16 App Router + TypeScript + Tailwind CSS v4 + Shadcn UI)
- **Authentication & State:**
  - `src/stores/auth-store.ts`: Holds the current user, organization memberships, active workspace ID (`activeOrgId`), and ephemeral access token in memory (`useAuthStore`), alongside session-bootstrapped refresh recovery (`ensureSession` / `bootstrapAuth`).
  - `src/stores/theme-store.ts`: Persists light/dark theme selection cleanly across visits.
  - `src/lib/api-client.ts`: Typed HTTP wrapper handling bearer authorization headers, credentialed `HttpOnly` refresh cookies, automatic 401 token refresh deduplication, and structured `ApiError` parsing.
- **Server-State & Caching:**
  - `src/components/providers/app-providers.tsx`: Configures TanStack Query (`QueryClient`) and Sonner toasts.
  - `src/lib/query-keys.ts`: Organization-scoped query key factory (`queryKeys.projects.*`, `queryKeys.issues.*`, `queryKeys.comments.*`) guaranteeing tenant isolation when switching workspaces.
  - `src/lib/api/`: Modular API clients (`projects.ts`, `issues.ts`, `comments.ts`) consuming typed contracts from `src/types/api.ts`.
- **Layout & Routes:**
  - `src/components/layout/app-shell.tsx`: Persistent navigation shell with `WorkspaceSwitcher`, theme toggle, and route navigation (`/`, `/projects`, `/issues/my`, `/issues`, `/settings`).
  - Implemented routes: Dashboard (`/`), Auth (`/login`, `/register`), Invitations (`/invite/[token]`), Projects (`/projects`, `/projects/[projectId]` with List & Kanban views), Workspace Issues (`/issues`, `/issues/my`, `/issues/[issueId]`), and Workspace Settings (`/settings`).
  - Future modules planned: Knowledge Base (`/documents`), AI Assistant (`/assistant`), and Reports (`/reports`).

### 2. `backend/` (FastAPI + SQLAlchemy 2.0 + Alembic + Redis)
- **Layered Architecture (`Endpoints → Services → Repositories → Models`):**
  - `app/api/deps.py`: Shared dependencies (`get_current_user`, `get_current_org_membership`, `require_org_roles`) enforcing JWT verification, Redis revocation checks, and multi-tenant RBAC.
  - `app/api/v1/endpoints/`: Thin HTTP route handlers (`health.py`, `auth.py`, `orgs.py`, `invitations.py`, `projects.py`, `issues.py`, `comments.py`) mounted under `/api/v1`.
  - `app/services/`: Domain logic, transactional boundaries, permission checks, and cross-tenant validation (`AuthService`, `OrganizationService`, `InvitationService`, `ProjectService`, `IssueService`, `CommentService`).
  - `app/repositories/`: Organization-scoped async SQLAlchemy 2.0 queries (`UserRepository`, `RefreshTokenRepository`, `OrganizationRepository`, `InvitationRepository`, `ProjectRepository`, `IssueRepository`, `CommentRepository`), using database-side aggregations and `SELECT ... FOR UPDATE` locks rather than in-Python loops.
  - `app/models/`: SQLAlchemy ORM entities (`User`, `Organization`, `Membership`, `OrganizationInvitation`, `RefreshToken`, `Project`, `Issue`, `Comment`, plus scaffolded `Document` and `DocumentChunk` tables for Phase 4+).
  - `app/schemas/`: Pydantic v2 request/response contracts with input normalization (such as uppercase project keys) and validation.
  - `app/core/`: `config.py` (`pydantic-settings`), `security.py` (Argon2id via `pwdlib` and JWT signing/verification via `pyjwt`), and `redis.py` (`jti` access-token blacklist helper).
  - `alembic/`: Async migration environment managing schema versions (`6e3f88ccbfb0` initial schema, `a0cbd2803244` invitations, `fc35baee1154` refresh tokens, `f7337b8e9869` issue constraints & indexes).

### 3. `infrastructure/` & Root Docker Configuration
- `docker-compose.yml` orchestrates `db`, `redis`, `backend`, and `frontend`.
- `infrastructure/docker/init-pgvector.sql` automatically enables the `vector` extension (`pgvector`) when PostgreSQL initializes.

---

## 2. Key Architectural Decisions (Phases 1–3)

1. **Sequential Per-Project Issue Numbering (`KEY-N`):**
   - Creating an issue acquires a row-level lock on the parent `Project` row (`SELECT ... FOR UPDATE`) inside the transaction, computes `COALESCE(MAX(issue_number), 0) + 1`, inserts the issue, and releases the lock on commit.
   - `UNIQUE(project_id, issue_number)` provides a database-level safety net.
2. **Restrictive Project Deletion & Transactional Org Cleanup:**
   - Projects cannot be deleted while issues exist (`409 Conflict`), preventing accidental loss of issues and comments.
   - Organization deletion executes ordered child-to-parent cleanup inside a single transaction.
3. **Auth Session Security:**
   - Short-lived bearer JWT access tokens stay in frontend memory; refresh tokens sit in `HttpOnly` cookies, rotate per use (`RefreshToken` table), and logout blacklists the active access token `jti` in Redis.
4. **Vector Storage Readiness (Planned Phase 4):**
   - `document_chunks` is already migrated with `embedding vector(1536)` and an HNSW `vector_cosine_ops` index ready for Gemini `gemini-embedding-2` ingestion, while storage/RAG pipelines remain intentionally unimplemented until Phase 4.

---

## 3. Docker Networking & Service Communication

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
