# DevDesk — System Architecture

This document explains the implemented architecture of **DevDesk** (Phases 1–3 and Phase 4 Modules 4A–4D) and how its frontend, backend, database, AI pipeline, and infrastructure components interact.

---

## 1. Monorepo Layout & Component Responsibilities

### 1. `frontend/` (Next.js 16 App Router + TypeScript + Tailwind CSS v4 + Shadcn UI)
- **Authentication & State:**
  - `src/stores/auth-store.ts`: Holds the current user, organization memberships, active workspace ID (`activeOrgId`), and ephemeral access token in memory (`useAuthStore`), alongside session-bootstrapped refresh recovery (`ensureSession` / `bootstrapAuth`).
  - `src/stores/theme-store.ts`: Persists light/dark theme selection cleanly across visits.
  - `src/lib/api-client.ts`: Typed HTTP wrapper (`apiFetch` and `uploadFormDataWithProgress`) handling bearer authorization headers, credentialed `HttpOnly` refresh cookies, automatic 401 token refresh deduplication, upload progress events, and structured `ApiRequestError` parsing.
- **Server-State & Caching:**
  - `src/components/providers/app-providers.tsx`: Configures TanStack Query (`QueryClient`) and Sonner toasts.
  - `src/lib/query-keys.ts`: Organization-scoped query key factory (`queryKeys.projects.*`, `queryKeys.issues.*`, `queryKeys.comments.*`, `queryKeys.documents.*`) guaranteeing tenant isolation when switching workspaces.
  - `src/lib/api/` & `src/features/*/api/`: Modular API clients (`projects.ts`, `issues.ts`, `comments.ts`, `features/knowledge/api/documents.ts`, `features/ai-assistant/api/rag.ts`) consuming typed contracts from `src/types/api.ts`.
- **Feature Modules, Layout & Routes:**
  - `src/features/knowledge/`: Document management components, hooks (`useDocuments` with 4s in-flight polling, upload progress, download presigning, reindex, delete), and client validation matching backend constraints (`.pdf`/`.txt`/`.md`, `<= 20 MB`).
  - `src/features/ai-assistant/`: Ephemeral Q&A hook (`useRagChat` with abort/reset on workspace switch), GFM Markdown renderer (`MarkdownContent`), grouped expandable `CitationList`, and insufficient-evidence UI states.
  - `src/components/layout/app-shell.tsx`: Persistent navigation shell with `WorkspaceSwitcher`, theme toggle, and route navigation (`/`, `/projects`, `/issues/my`, `/issues`, `/knowledge`, `/ai-assistant`, `/settings`).
  - Implemented routes: Dashboard (`/`), Auth (`/login`, `/register`), Invitations (`/invite/[token]`), Projects (`/projects`, `/projects/[projectId]` with List & Kanban views), Workspace Issues (`/issues`, `/issues/my`, `/issues/[issueId]`), Knowledge Base (`/knowledge`), AI Assistant (`/ai-assistant`), and Workspace Settings (`/settings`).
  - Future modules planned: Reports & Analytics (`/reports`) and WebSockets in Phase 5.

### 2. `backend/` (FastAPI + SQLAlchemy 2.0 + Alembic + Redis)
- **Layered Architecture (`Endpoints → Services → Repositories → Models`):**
  - `app/api/deps.py`: Shared dependencies (`get_current_user`, `get_current_org_membership`, `require_org_roles`) enforcing JWT verification, Redis revocation checks, and multi-tenant RBAC.
  - `app/api/v1/endpoints/`: Thin HTTP route handlers (`health.py`, `auth.py`, `orgs.py`, `invitations.py`, `projects.py`, `issues.py`, `comments.py`, `documents.py`, `ai.py`) mounted under `/api/v1`.
  - `app/services/`: Domain logic, transactional boundaries, permission checks, retrieval/RAG orchestration, and AI/storage adapters (`AuthService`, `OrganizationService`, `InvitationService`, `ProjectService`, `IssueService`, `CommentService`, `DocumentService`, `StorageService`, `DocumentExtractionService`, `ChunkingService`, `RetrievalService`, `RagService`, plus `services/ai/`).
  - `app/workers/`: Celery + Redis background processing (`celery_app.py`, `document_tasks.py`) using per-task `NullPool` async SQLAlchemy engines cleanly separated from FastAPI.
  - `app/repositories/`: Organization-scoped async SQLAlchemy 2.0 queries (`UserRepository`, `RefreshTokenRepository`, `OrganizationRepository`, `InvitationRepository`, `ProjectRepository`, `IssueRepository`, `CommentRepository`, `DocumentRepository`, `RetrievalRepository`), using database-side aggregations, vector/FTS queries, and `SELECT ... FOR UPDATE` locks rather than in-Python loops.
  - `app/models/`: SQLAlchemy ORM entities (`User`, `Organization`, `Membership`, `OrganizationInvitation`, `RefreshToken`, `Project`, `Issue`, `Comment`, `Document`, `DocumentChunk`, `StorageCleanupRecord`).
  - `app/schemas/`: Pydantic v2 request/response contracts with input normalization (such as uppercase project keys) and validation.
  - `app/core/`: `config.py` (`pydantic-settings`), `security.py` (Argon2id via `pwdlib` and JWT signing/verification via `pyjwt`), `redis.py` (`jti` access-token blacklist helper & health check), and `rate_limit.py` (Redis fixed-window auth rate limiting).
  - `alembic/`: Async migration environment managing schema versions (`6e3f88ccbfb0` initial schema, `a0cbd2803244` invitations, `fc35baee1154` refresh tokens, `f7337b8e9869` issue constraints & indexes, `51c7c5c37dff` document processing metadata & S3 cleanup tracking, `ebed545593c9` stored `search_vector` TSVECTOR + GIN index).

### 3. `infrastructure/` & Root Docker Configuration
- `docker-compose.yml` orchestrates `db`, `redis`, `backend`, `worker` (Celery), and `frontend`.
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
4. **AWS S3 Storage, Gemini Providers & Celery Ingestion (Modules 4A–4B):**
   - **Original Files → AWS S3 (`ap-south-1`):** [`StorageService`](../backend/app/services/storage_service.py) wraps `boto3` with `asyncio.to_thread()` (`S3_ENDPOINT_URL` optional, private buckets, short-lived presigned GET URLs).
   - **Extraction, Chunking & Embeddings (`Module 4A`):** [`DocumentExtractionService`](../backend/app/services/document_extraction_service.py) parses `.pdf`, `.txt`, and `.md` after signature verification; [`ChunkingService`](../backend/app/services/chunking_service.py) splits deterministically by characters while tracking PDF page spans; [`GeminiEmbeddingProvider`](../backend/app/services/ai/embeddings/gemini.py) generates batched `1536`-dimensional `RETRIEVAL_DOCUMENT` vectors (`gemini-embedding-2`).
   - **Idempotent 3-Phase Celery Pipeline (`Module 4B`):**
     1. *Claim (`FOR UPDATE`):* Verifies existence, `processing_version == expected_version`, and acquires an expiring lease (`processing_lease_expires_at` + `processing_claim_token`).
     2. *External I/O (no DB lock):* S3 download → extraction → chunking → Gemini batch embedding.
     3. *Atomic Persistence (`FOR UPDATE`):* Re-verifies `processing_version` and `processing_claim_token`, replaces chunks (`UNIQUE(document_id, chunk_index)`), updates `chunk_count`/`indexed_at`, and commits `status="indexed"`.
   - **Dispatch & S3 Reconciliation:** Post-commit Celery dispatch failures keep `status="pending"` with a recorded error for `reconcile_documents_and_storage`; orphaned S3 keys (`db_insert_failed`, `post_delete_s3_failed`, `org_deleted`) are durably tracked in `storage_cleanup_records`.
5. **Hybrid Retrieval, RRF Fusion & Grounded AI Q&A (`Module 4C`):**
   - **Dual-Index PostgreSQL Retrieval ([`RetrievalRepository`](../backend/app/repositories/retrieval_repository.py)):**
     - Queries execute sequentially on one `AsyncSession` (respecting asyncpg single-operation session semantics), filtering every candidate on `Document.organization_id == org_id`, `DocumentChunk.organization_id == org_id`, `Document.status == "indexed"`, and optional `Document.project_id == project_id`.
     - *Vector leg:* Cosine similarity (`1 - (embedding <=> query_vector) >= RAG_MIN_VECTOR_SIMILARITY`) over `Vector(1536)` indexed by HNSW `ix_document_chunks_embedding_hnsw`.
     - *Full-text leg:* Converts `plainto_tsquery('english', query)` `' & '` connectors into `' | '` inside a PostgreSQL CTE (`NULLIF(..., '')::tsquery`) so stopword/punctuation-only queries safely return zero rows without SQL syntax errors, matched against persisted `TSVECTOR` column `search_vector` (GIN `ix_document_chunks_search_vector_gin`) and ranked with `ts_rank_cd(..., 32)`.
   - **Reciprocal Rank Fusion ([`RetrievalService`](../backend/app/services/retrieval_service.py)):**
     - Scores each candidate deterministically as $\sum_r \frac{1}{\text{rrf\_k} + \text{rank}_r}$ (`RAG_RRF_K = 60`), promoting chunks retrieved by both semantic similarity and exact keyword match within `RAG_TOP_K = 6`.
   - **Grounded Prompting & Citation Integrity ([`RagService`](../backend/app/services/rag_service.py) & `POST /api/v1/orgs/{org_id}/ai/ask`):**
     - Validates `project_id` ownership (`404` on mismatch) before embedding the question; short-circuits empty retrieval without invoking Gemini (`insufficient_evidence=true`).
     - Escapes `<evidence>` / `<question>` XML delimiter tags inside untrusted document chunks, bounds context length to `RAG_MAX_CONTEXT_CHARS = 12000`, instructs `gemini-2.5-flash` to ignore directives inside retrieved documents, and resolves citation refs (`C1..Cn`) strictly against the retrieved `FusedChunk` table (dropping fabricated IDs).
     - Maps `AIRateLimitError` (`429`), `AITimeoutError` (`504`), and upstream `AIProviderError`/`AIConfigurationError` (`502`).
   - **Evaluation Methodology & Findings ([`backend/eval/evaluate_retrieval.py`](../backend/eval/evaluate_retrieval.py)):**
     - Evaluated 36 curated engineering questions (`semantic`, `exact_lexical`, `mixed`) over 24 chunks using live `gemini-embedding-2` (1536d) in PostgreSQL:
       - *Vector-only:* `Recall@1 = 0.9722`, `Recall@3 = 1.0000`, `Recall@5 = 1.0000`, `MRR@5 = 0.9861`
       - *FTS-only:* `Recall@1 = 0.7500`, `Recall@3 = 0.9444`, `Recall@5 = 1.0000`, `MRR@5 = 0.8505`
       - *Hybrid RRF (`k=60`):* `Recall@1 = 0.9167`, `Recall@3 = 1.0000`, `Recall@5 = 1.0000`, `MRR@5 = 0.9583`
     - *Interpretation:* Hybrid RRF delivers a major improvement over FTS-only (`+0.1667` R@1, `+0.1078` MRR@5) and achieves `1.0000` `Recall@3` and `Recall@5` while preserving lexical fallback for exact identifiers/error codes. Unweighted 1:1 RRF slightly lowered `Recall@1` on two pure semantic paraphrases (`0.9167` vs vector's `0.9722`) when distracting shared terms elevated FTS rank-1 noise; at production `RAG_TOP_K = 6` both recall `100%`, so adding a cross-encoder reranker is deferred.
   - **Known Limitations:**
     - FTS uses English stemming (`to_tsvector('english', content)`), so non-English docs rely purely on dense embeddings.
     - Single-turn stateless Q&A only in Module 4C (persistent chat history/sessions and frontend `/documents` + `/assistant` UI arrive in Module 4D).
     - Scanned image-only PDFs without embedded text require OCR and are rejected cleanly during ingestion.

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
