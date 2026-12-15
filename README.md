# DevDesk — AI-Powered Engineering Management Platform

DevDesk is a multi-tenant engineering project management and internal knowledge assistant platform combining issue/project tracking (inspired by Linear and Plane) with a Retrieval-Augmented Generation (RAG) pipeline over internal technical documentation.

> **Current Status:** Phase 4 (Modules 4A–4D) Complete — Auth, Workspaces, Projects, Issues, Comments, Dashboard, AWS S3 `StorageService`, Gemini AI providers, Celery + Redis document ingestion, Hybrid pgvector + FTS retrieval & Q&A (`/ai/ask`), and the Knowledge Base (`/knowledge`) + AI Assistant (`/ai-assistant`) frontend interfaces are implemented. Reports & Analytics and WebSocket real-time updates remain scoped for Phase 5.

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

### Implemented Storage, AI, Ingestion & RAG Pipeline (Modules 4A–4C)
- **AWS S3 Storage (`StorageService`):** `boto3`-based provider-neutral storage adapter (`S3_ENDPOINT_URL` optional, defaulting to AWS S3 in `ap-south-1`) supporting async upload, download, delete, short-lived presigned download URLs, and bucket health verification (`head_bucket`).
- **Modular AI & Document Processing (`Module 4A`):**
  - Provider-independent `EmbeddingProvider` and `LLMProvider` interfaces backed by Google Gemini (`gemini-embedding-2` @ `1536` dimensions with `RETRIEVAL_DOCUMENT` / `RETRIEVAL_QUERY` task types, and `gemini-2.5-flash`).
  - `DocumentExtractionService` supporting `.pdf` (`pypdf`), `.txt`, and `.md` (extension, MIME, and file signature checks, encrypted/malformed/no-OCR-text handling) and deterministic character-based `ChunkingService` preserving page citations.
- **Knowledge Base APIs & Celery Worker (`Module 4B`):**
  - Organization-scoped endpoints (`/api/v1/orgs/{org_id}/documents`) for bounded streaming upload, filtering/search/pagination, metadata lookup, presigned download URLs, RBAC-protected reindex (`POST .../reindex`), and safe delete (`DELETE ...`).
  - Dedicated **Celery + Redis** background worker executing a 3-phase idempotent lifecycle (`claim with FOR UPDATE & lease → external S3/extraction/Gemini → atomic chunk persistence`) with `processing_version` concurrency guards, exponential backoff retries, dispatch failure recovery, and durable S3 orphan cleanup reconciliation (`storage_cleanup_records`).
- **Hybrid Retrieval, Grounded RAG Q&A & Evaluation (`Module 4C`):**
  - PostgreSQL hybrid retrieval combining **pgvector cosine similarity** (`ix_document_chunks_embedding_hnsw`) and **stemmed English FTS** (`document_chunks.search_vector` stored generated `TSVECTOR` + `ix_document_chunks_search_vector_gin`), merged with **Reciprocal Rank Fusion (`rrf_k=60`)** and strict organization/project isolation.
  - Grounded Q&A endpoint (`POST /api/v1/orgs/{org_id}/ai/ask`) wrapping retrieved text inside XML `<retrieved_evidence>` untrusted-data boundaries, validating citations exclusively against retrieved `chunk_id`s, short-circuiting empty retrieval before LLM invocation, and signaling `insufficient_evidence` explicitly.
  - 36-question retrieval evaluation benchmark (`backend/eval/evaluate_retrieval.py`) comparing vector-only, FTS-only, and hybrid RRF on `Recall@K` and `MRR@5`.

- **Knowledge Base UI (`Module 4D`, `/knowledge`):** Drag-and-drop and file picker upload (`.pdf`, `.txt`, `.md` up to `20 MB`) with live XHR upload progress, title/project/status search & sorting, pagination, automated `4s` polling while `pending`/`processing`, metadata inspection modal, presigned S3 download, RBAC-aware reindex/retry, and delete confirmation dialog.
- **AI Assistant UI (`Module 4D`, `/ai-assistant`):** Organization-wide or project-scoped Q&A workspace, Enter-to-send / Shift+Enter composer, duplicate-submission prevention, GFM Markdown rendering (`react-markdown` + `remark-gfm`) with copyable code blocks, grouped expandable source citations (`p.`/`pp.` ranges and retrieval badges), explicit insufficient-evidence warnings, error retry, and automatic state isolation on workspace switch.

### Planned (Upcoming Phases)
- **Reports & Real-Time Updates (`Phase 5`):** Productivity analytics (`/reports`) and WebSocket event streams.

---

## 2. Technology Stack

- **Frontend:** Next.js 16 (App Router, Turbopack), React 19, TypeScript 5, Tailwind CSS v4, Shadcn UI (`@base-ui/react`), Lucide icons, TanStack Query v5, Zustand v5, React Hook Form + Zod v4, `react-markdown` + `remark-gfm`, Sonner
- **Backend:** Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2.0 (async via `asyncpg`), Alembic, PyJWT, `pwdlib[argon2]`, `boto3` (AWS S3), `celery` + Redis, `pypdf`, `python-multipart`
- **Database & Infrastructure:** PostgreSQL 16 + `pgvector` (`vector(1536)` + HNSW index), Redis 7
- **DevOps:** Docker, Docker Compose
- **Testing & Quality:** Pytest + `pytest-asyncio` + `httpx` (against live PostgreSQL & Redis), Vitest + React Testing Library + `jsdom`, TypeScript compiler (`tsc --noEmit`), ESLint (`eslint-config-next`), Postman API collection (`docs/postman/DevDesk_API.postman_collection.json`)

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
│   │   │       │   ├── documents.py
│   │   │       │   ├── health.py
│   │   │       │   ├── invitations.py
│   │   │       │   ├── issues.py
│   │   │       │   ├── orgs.py
│   │   │       │   └── projects.py
│   │   │       └── router.py
│   │   ├── core/                # config.py, rate_limit.py, redis.py, security.py
│   │   ├── db/                  # base.py, session.py
│   │   ├── models/              # user.py, organization.py, refresh_token.py, project.py, issue.py, document.py
│   │   ├── repositories/        # PostgreSQL data access modules
│   │   ├── schemas/             # Pydantic v2 contracts
│   │   ├── services/            # ai/, chunking_service.py, document_extraction_service.py, document_service.py, storage_service.py, ...
│   │   ├── workers/             # celery_app.py, document_tasks.py
│   │   └── main.py
│   ├── tests/
│   │   ├── conftest.py
│   │   ├── test_ai_config.py
│   │   ├── test_ai_providers.py
│   │   ├── test_auth.py
│   │   ├── test_chunking.py
│   │   ├── test_comments.py
│   │   ├── test_document_extraction.py
│   │   ├── test_document_worker.py
│   │   ├── test_documents.py
│   │   ├── test_health.py
│   │   ├── test_issues.py
│   │   ├── test_projects.py
│   │   └── test_storage.py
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
| `LLM_API_KEY`, `S3_*` | Gemini API & AWS S3 (`ap-south-1`) credentials | Yes (Phase 4 ingestion) |
| `LLM_PROVIDER`, `LLM_MODEL`, `EMBEDDING_*` | Provider (`gemini`), models (`gemini-2.5-flash`, `gemini-embedding-2`), dim `1536` | Yes |
| `CELERY_BROKER_URL`, `CELERY_RESULT_BACKEND` | Optional Celery Redis URLs (default cleanly to `REDIS_URL`) | Optional |
| `DOCUMENT_PROCESSING_LEASE_SECONDS`, `MAX_DOCUMENT_SIZE_MB` | Worker lease TTL (default `360`s) and max upload size (default `20` MB) | Optional |
| `RAG_TOP_K`, `RAG_VECTOR_CANDIDATES`, `RAG_FTS_CANDIDATES`, `RAG_MIN_VECTOR_SIMILARITY`, `RAG_RRF_K`, `RAG_MAX_CONTEXT_CHARS` | Hybrid retrieval candidate pools, cosine threshold (`0.25`), RRF constant (`60`), and context char cap (`12000`) | Optional |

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

To run frontend tests and static verification checks from `frontend/`:

```powershell
npm test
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
5. Start the Celery worker in a separate terminal (from `backend/`, requires `db`, `redis`, S3, and Gemini key):
   ```powershell
   # Windows requires --pool=solo (or --pool=threads)
   .\.venv\Scripts\python.exe -m celery -A app.workers.celery_app worker --pool=solo --loglevel=info
   ```
   *(Optional periodic reconciliation scheduler: run `-m celery -A app.workers.celery_app beat --loglevel=info` or append `-B` on Linux/Docker.)*
6. Run the backend test suite (requires `db` and `redis` running):
   ```powershell
   .\.venv\Scripts\python.exe -m pytest -v
   ```
   *(Using `python -m pytest` avoids Windows Application Control blocks on `pytest.exe`.)*
7. Run the 36-question retrieval evaluation benchmark (requires `db` running and Gemini key configured):
   ```powershell
   .\.venv\Scripts\python.exe -m eval.evaluate_retrieval
   ```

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

## 13. AWS S3 Storage Setup & Verification (Phase 4 Preparation)

DevDesk stores original uploaded technical documents privately in **Amazon Web Services S3** (configured for **`ap-south-1` / Mumbai** by default), while PostgreSQL + `pgvector` stores document metadata, extracted chunks, and embeddings.

### 1. Check Pricing & Set Billing Alerts First
AWS S3 is usage-based (do not assume Cloudflare R2 free-tier allowances apply):
1. Check your AWS account's current Free Tier eligibility in **Billing and Cost Management**.
2. Review S3 Standard storage and PUT/GET request pricing for **`ap-south-1` (Mumbai)**.
3. Create an **AWS Budget** alert (e.g., a \$1–\$5/month email alert) in the AWS Billing console before testing uploads.

### 2. Create a Private S3 Bucket
1. Open the AWS S3 Console (`https://s3.console.aws.amazon.com/s3/buckets`) and choose region **Asia Pacific (Mumbai) `ap-south-1`**.
2. Click **Create bucket** and name it `devdesk-docs` *(S3 bucket names are globally unique; if `devdesk-docs` is unavailable, add a unique suffix and update `S3_BUCKET_NAME` to match)*.
3. Keep **Block all public access** enabled (**ON**) and default server-side encryption enabled.

### 3. Create a Least-Privilege IAM Identity
Never use AWS root access keys or expose AWS keys to `frontend/` (`NEXT_PUBLIC_*`).
1. In **IAM → Policies → Create policy**, attach a scoped policy restricted solely to your bucket:
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["s3:ListBucket"],
         "Resource": "arn:aws:s3:::devdesk-docs"
       },
       {
         "Effect": "Allow",
         "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
         "Resource": "arn:aws:s3:::devdesk-docs/*"
       }
     ]
   }
   ```
2. Create a dedicated IAM user (e.g., `devdesk-local-s3`), attach the policy above, and generate an Access Key for local development. *(In production deployments on AWS ECS/EC2, prefer IAM roles over static access keys.)*

### 4. Configure Local Credentials
In your root `.env` file (or via `aws configure` in `~/.aws/credentials`, leaving `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` blank):
```env
S3_ENDPOINT_URL=
S3_ACCESS_KEY_ID=your_aws_access_key_id
S3_SECRET_ACCESS_KEY=your_aws_secret_access_key
S3_BUCKET_NAME=devdesk-docs
S3_REGION=ap-south-1
```

### 5. Verify Bucket Access, Upload, Presigned URL & Cleanup
After configuring `.env`, run from `backend/` to verify end-to-end S3 connectivity (uploads a tiny test object, downloads it, generates a presigned URL, and deletes it immediately):
```powershell
.\.venv\Scripts\python.exe -c "import asyncio; from app.services.storage_service import StorageService; asyncio.run(StorageService().verify_bucket_access())"
```

---

## 14. Document Ingestion Lifecycle, Worker & Recovery (Module 4B)

- **Upload Endpoints (`/api/v1/orgs/{org_id}/documents`):**
  - Supports **PDF (`.pdf`)**, **Plain Text (`.txt`)**, and **Markdown (`.md`)** up to `MAX_DOCUMENT_SIZE_MB` (`20` MB default).
  - Streams uploads in 64 KiB chunks, verifies extension, declared MIME type, actual file signature (`%PDF-` for PDFs; UTF-8 text without binary magic/NUL bytes for `.txt`/`.md`), and optional same-org `project_id`.
  - Uploads privately to AWS S3 (`orgs/{org_id}/documents/{document_id}/{filename}`), commits PostgreSQL metadata (`status="pending"`, `processing_version=1`), and dispatches Celery post-commit.
- **Document Status Lifecycle:** `pending` → `processing` (with bounded lease `processing_lease_expires_at` + unique `processing_claim_token`) → `indexed` (atomic chunk replacement + commit) or `failed` (`error_message` populated).
- **Idempotency, Lease Recovery & Retries:**
  - The Celery task uses a 3-phase flow (`Claim FOR UPDATE → External S3/Extraction/Gemini outside DB lock → Atomic Chunk Persistence FOR UPDATE`) with a per-task `NullPool` async engine.
  - Permanent errors (`DocumentExtractionError`, missing S3 keys, non-429 4xx errors) mark `failed` immediately. Transient failures (`AIRateLimitError`, `AITimeoutError`, 5xx/network errors) retry with exponential backoff (`max_retries=3`), and stale workers verify `processing_version` and `processing_claim_token` before writing so deleted or re-indexed versions are never overwritten.
  - Missed dispatches, expired processing leases, and failed post-delete S3 cleanups (`storage_cleanup_records`) are recovered cleanly by `reconcile_documents_and_storage`.

---

## 15. Hybrid Retrieval, Grounded RAG Q&A & Evaluation (Module 4C)

- **Endpoint:** `POST /api/v1/orgs/{org_id}/ai/ask` (requires JWT authentication and active organization membership; optional `project_id` must belong to `{org_id}` or returns `404`).
- **Request Body:** `{ "question": "...", "project_id": "<optional UUID>", "top_k": <optional int 1..12> }`
- **Retrieval Pipeline:**
  1. Embed `question` with `GeminiEmbeddingProvider` (`gemini-embedding-2`, `1536`d, `RETRIEVAL_QUERY`).
  2. Query `document_chunks` joined with `documents` where `organization_id == org_id` and `status == "indexed"` sequentially across two backends:
     - **Dense Vector Search:** `pgvector` cosine distance (`<= 1 - RAG_MIN_VECTOR_SIMILARITY`), accelerated by HNSW index `ix_document_chunks_embedding_hnsw`.
     - **Full-Text Search:** Stemmed English OR `tsquery` derived safely from `plainto_tsquery` matched against stored generated `TSVECTOR` column `search_vector` via GIN index `ix_document_chunks_search_vector_gin` and ranked by `ts_rank_cd(..., 32)`.
  3. Fuse rankings via **Reciprocal Rank Fusion** (`score = sum(1 / (RAG_RRF_K + rank))`, `k=60`).
- **Grounding & Prompt-Injection Protection:**
  - Empty retrieval short-circuits before calling Gemini (`grounded=false`, `insufficient_evidence=true`, `citations=[]`).
  - Retrieved chunks are formatted inside `<retrieved_evidence>` with literal `<evidence>` / `</evidence>` / `<question>` tags XML-escaped; `RagService` resolves citation IDs exclusively against retrieved `FusedChunk` records, stripping unverified IDs.
- **Evaluation Benchmark Results (36 questions / 24 chunks, `gemini-embedding-2` 1536d):**
  - **Vector:** `Recall@1 = 0.9722`, `Recall@3 = 1.0000`, `Recall@5 = 1.0000`, `MRR@5 = 0.9861`
  - **FTS:** `Recall@1 = 0.7500`, `Recall@3 = 0.9444`, `Recall@5 = 1.0000`, `MRR@5 = 0.8505`
  - **Hybrid RRF (`k=60`):** `Recall@1 = 0.9167`, `Recall@3 = 1.0000`, `Recall@5 = 1.0000`, `MRR@5 = 0.9583`
  - *Takeaway:* Hybrid RRF strongly outperforms FTS alone and ties vector search at `Recall@3 = 1.0000` / `Recall@5 = 1.0000`, so adding an extra cross-encoder reranker is unnecessary at this stage.

---

## 16. Knowledge Base & AI Assistant Frontend (Module 4D)

- **Required Environment Variable (`frontend/.env.local`):**
  - `NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1` (all Knowledge Base uploads, presigned URL requests, and AI queries route strictly through FastAPI; AWS and Gemini credentials are never exposed to the browser).
- **Frontend API Integration:**
  - [`documentsApi`](frontend/src/features/knowledge/api/documents.ts): Uses [`uploadFormDataWithProgress`](frontend/src/lib/api-client.ts) (`XMLHttpRequest` + automatic 401 token refresh) for multipart uploads with progress reporting, plus [`apiFetch`](frontend/src/lib/api-client.ts) for listing, metadata lookup, presigned S3 download URLs, reindex, and delete.
  - [`ragApi`](frontend/src/features/ai-assistant/api/rag.ts): Sends `POST /orgs/{org_id}/ai/ask` with optional `project_id` and request `AbortSignal`.
- **Multi-Tenant Isolation:**
  - All document and project caches are scoped under `queryKeys.documents.*` (`["orgs", orgId, "documents", ...]`) and `queryKeys.projects.*`.
  - Both `/knowledge` and `/ai-assistant` key their workspace content components by `activeOrgId`, clearing active chat transcripts, aborting in-flight RAG calls, and resetting project filters immediately on workspace switches.
- **Known Limitations:**
  - Chat history on `/ai-assistant` is ephemeral in component state for the active browser session only (not persisted to a backend database yet).
  - AI responses arrive as complete JSON payloads rather than token-by-token SSE streaming.
  - Scanned image-only PDFs without embedded text require OCR and report ingestion errors cleanly.

---

## 17. Troubleshooting

- **`docker` command not found:** Install Docker Desktop and ensure it is running and added to your system `PATH`.
- **Port `5432` conflict / pgAdmin password error on Windows:** If a native Windows PostgreSQL service is already listening on `5432`, set `POSTGRES_PORT=5433` and `:5433/` in `DATABASE_URL` inside `.env`.
- **Frontend shows "Backend API unreachable":** Confirm FastAPI is running on port `8000` and `NEXT_PUBLIC_API_URL` matches `http://localhost:8000/api/v1`.
- **Health endpoint shows `database: disconnected`:** Ensure PostgreSQL is running (`docker compose up -d db`) and `DATABASE_URL` in `.env` uses `localhost` (with `POSTGRES_PORT`) when running FastAPI outside Docker, or `db:5432` when running inside Docker.
- **Tests fail with Redis/Postgres connection errors:** Confirm `docker compose up -d db redis` is running and `.env` matches your container ports.
