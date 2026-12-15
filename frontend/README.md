# DevDesk Frontend

Next.js 16 (App Router) + TypeScript + Tailwind CSS v4 + Shadcn UI (`@base-ui/react`) web client for **DevDesk**.

## Environment Variables

Copy `.env.example` to `.env.local` inside `frontend/`:

```env
NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
```

No AWS S3 keys, Gemini API keys, or JWT signing secrets belong in frontend environment variables.

## Local Development

```powershell
npm install
npm run dev
```

Open `http://localhost:3000`.

## Implemented Phase 4D Feature Modules

- **`src/features/knowledge/`** (`/knowledge`):
  - Drag-and-drop / file picker document upload (`.pdf`, `.txt`, `.md`, max `20 MB`) with XHR upload progress via `uploadFormDataWithProgress`.
  - Search by title, project/status filtering, sorting, pagination, automated `4s` TanStack Query polling while `pending`/`processing`, metadata inspection modal, short-lived S3 presigned URL downloads, reindex triggers, and delete confirmation dialogs.
- **`src/features/ai-assistant/`** (`/ai-assistant`):
  - Session-only grounded Q&A workspace connected to `POST /api/v1/orgs/{org_id}/ai/ask`.
  - Organization-wide vs. project-specific retrieval scope selector, GFM Markdown rendering (`react-markdown` + `remark-gfm`) with copyable code blocks, grouped expandable citation cards (`p.`/`pp.` ranges, chunk index, RRF/vector/FTS scores), explicit insufficient-evidence notices, error retry, and automatic chat reset on workspace switch.

## Verification Commands

```powershell
npm test          # Vitest + React Testing Library unit/integration tests
npx tsc --noEmit  # Strict TypeScript check
npm run lint      # ESLint (eslint-config-next)
npm run build     # Next.js production build
```

## Known Limitations

- `/ai-assistant` conversation history is session-local (resets on reload or workspace switch) until persistent chat history is introduced.
- Responses are returned as complete JSON rather than streaming tokens.
- Reports & Analytics (`/reports`) remains scheduled for Phase 5.
