# DevDesk — UI/UX Design System & Guidelines

UI/UX is a first-class requirement for **DevDesk**. Every screen follows the **Precision Obsidian & Paper** design system—inspired by the clarity and precision of Linear, Plane, Notion, and Vercel—while keeping a cohesive DevDesk visual identity.

---

## 1. Visual Identity: Precision Obsidian & Paper

### Surface & Accent Tokens (`frontend/src/app/globals.css`)

Both themes set native `color-scheme` (`light` / `dark`) and initialize synchronously before hydration via an inline anti-FOUC script in `app/layout.tsx`.

| Token | Dark Theme (Default) | Light Theme | Usage |
|---|---|---|---|
| `--surface-canvas` / `--background` | `#0e0f12` | `#fcfcfd` | Main application canvas |
| `--surface-sidebar` / `--sidebar` | `#121418` | `#f5f6f8` | Persistent left sidebar, Kanban column backdrop |
| `--surface-panel` / `--card` | `#16181d` | `#ffffff` | Cards, table shells, composer containers |
| `--surface-elevated` / `--popover` | `#1c1f26` | `#ffffff` | Menus, popovers, dropdowns, modals |
| `--surface-sunken` | `#0b0c0f` | `#f0f2f5` | Table headers, code blocks, subtle recessed wells |
| `--brand` | `#6382ff` | `#3b5bdb` | Restrained accent: active nav bar, Ask AI CTAs, citations |
| `--brand-soft` / `--brand-border` | `rgb(99 130 255 / 0.13)` / `0.30` | `rgb(59 91 219 / 0.09)` / `0.24` | Focus highlights, drop targets, brand badges |
| `--border` | `rgb(255 255 255 / 0.08)` | `rgb(15 23 42 / 0.09)` | Hairline structural borders |

### Semantic Status & Priority Tokens

Use semantic classes instead of hardcoded Tailwind palette colors (`emerald-*`, `amber-*`, `zinc-*`, etc.):
- **Statuses:** `--status-todo`, `--status-progress`, `--status-review`, `--status-done` (plus `-soft` and `-border` variants). Used identically across issues, Kanban columns, progress bars, dashboard breakdowns, and RAG document states (`pending` → progress, `processing` → review, `indexed` → done, `failed` → priority-urgent).
- **Priorities & Errors:** `--priority-low`, `--priority-medium`, `--priority-high`, `--priority-urgent` (plus `--priority-urgent-soft` and `--priority-urgent-border` for inline alerts, failed ingestion reasons, and destructive zones).
- **Empty Progress Tracks:** Use `bg-foreground/10` so `0%` progress bars stay clearly legible against both dark and light card surfaces.

### Typography, Radii & Elevation
- **Fonts:** `Geist Sans` (`--font-sans` / `--font-heading`) for UI text and `Geist Mono` (`--font-mono`) for issue keys (`EHP-1`), project keys, chunk counts, scores, slugs, and IDs. Use `tabular-nums` for aligned counts and timestamps.
- **Control Scale:** Compact `h-8` filter/action controls (`sm`), `h-9` form inputs & dialog actions (`md`), `h-6` inline table/card triggers (`xs`).
- **Radii:** `6px` (`rounded-md`) controls and badges, `8px` (`rounded-lg`) panels/cards/tables, `12px` (`rounded-xl`) overlays and brand callouts.
- **Elevation:** Restrained hairline borders on resting surfaces; `--shadow-overlay` reserved for popovers, modals, command palette, and active Kanban drag states.

**Avoid:** Excessive gradients, unnecessary glassmorphism, oversized KPI cards, hardcoded color classes, native `<select>` elements, and decorative charts without real data.

---

## 2. Information Architecture & Layouts

### Grouped Sidebar (`navigation-config.ts` & `AppShell`)
- **Overview:** Dashboard (`/`)
- **Work:** Projects (`/projects`), My Issues (`/issues/my`), All Issues (`/issues`)
- **Knowledge:** Knowledge Base (`/knowledge`), AI Assistant (`/ai-assistant`)
- **System:** Reports & Analytics *(planned Phase 5, disabled)*, Settings (`/settings`)

### Top Navigation Bar (`AppShell`)
- Responsive hamburger trigger (mobile `< md`), nested workspace-aware **breadcrumbs**, **Command Palette** trigger (`Ctrl+K` / `⌘K`), live **`HealthStatusPopover`** (FastAPI, PostgreSQL/pgvector, Redis), and **`ThemeToggle`**.
- Hidden Next.js Cache Components route trees guard global shortcuts via element visibility checks so only the active `AppShell` opens the Command Palette.

### Page Width & Viewport Modes
- `contentWidth="default"` (`max-w-6xl`): standard centered pages.
- `contentWidth="wide"` (`max-w-[1440px]`): Dashboard, Projects, Project Detail (4-column Kanban), All/My Issues, Issue Detail, Knowledge Base, Settings.
- `fullHeight` (`h-dvh overflow-hidden`): AI Assistant dedicated chat viewport with a fixed compact toolbar, independently scrolling message thread (`max-w-4xl`), and bottom-anchored composer.

### Auth Shell (`AuthLayout`)
- Shared header (`DevDeskLogo` + `ThemeToggle`), centered `max-w-[400px]` form surface, semantic error alerts, and consistent footer links across `/login`, `/register`, and `/invite/[token]`.

---

## 3. Reusable Component Conventions

Prefer reusing established primitives over creating ad-hoc screen markup:

| Component | Path | Purpose |
|---|---|---|
| `DevDeskLogo` | `components/brand/devdesk-logo.tsx` | Brand mark & optional wordmark |
| `AppShell` | `components/layout/app-shell.tsx` | Sidebar, breadcrumbs, Command Palette, Health popover |
| `PageHeader` | `components/layout/page-header.tsx` | Consistent page title, description, and right-aligned actions |
| `AppSelect` | `components/ui/app-select.tsx` | Accessible Base UI select replacing all native `<select>` controls (supports `dotColor`, `icon`, `avatarText`, `description`, `prefix`, empty-string sentinel, `modal`) |
| `SegmentedControl` | `components/ui/segmented-control.tsx` | Pressed-state view/theme toggles (Kanban/List, Dark/Light) |
| `DataTableShell` / `PaginationBar` | `components/ui/data-table-shell.tsx` | Semantic `<table>` shell and uniform pagination footer |
| `EmptyState` / `ErrorBanner` | `components/ui/state-blocks.tsx` | Consistent empty, filtered-empty, and retryable error feedback |
| `InlineStatusSelect` | `components/issues/inline-status-select.tsx` | Normalized `min-w-[114px]` status pill dropdown |
| `StatusBadge` / `PriorityIndicator` / `IssueTypeBadge` | `components/issues/` | Semantic issue indicators (never color alone) |
| `DocumentStatusBadge` | `features/knowledge/components/` | `pending`, `processing`, `indexed`, `failed` pills |
| `AuthLayout` | `components/auth/auth-layout.tsx` | Shared layout for Login, Register, and Invitation Acceptance |
| `PasswordInput` | `components/ui/password-input.tsx` | Accessible password field with Show/Hide visibility toggle |

### Form & Accessibility Standards
- Always generate unique DOM IDs with React `useId()` so client-side navigation under Next.js Cache Components never creates duplicate form field IDs.
- Give every interactive input/textarea an explicit `id`, `name`, or accessible label.
- Pair status/priority colors with icons, dots, and text labels (never color alone).
- Support keyboard navigation (`Ctrl/⌘+K`, `Escape`, `ArrowUp/Down`, `Enter`, `Shift+Enter`, `Ctrl/⌘+Enter`) and visible focus rings (`focus-visible:ring-2`).
- Use confirmation dialogs for destructive operations (`Delete project`, `Delete issue`, `Delete comment`, `Delete document`, `Remove member`, `Delete workspace`).

---

## 4. Screen Guidelines

- **Dashboard (`/`):** Command-center hierarchy (greeting + quick actions, unified 4-column summary strip, `My Focus`, `Triage Queue`, `Recently Updated`, stacked `Issue Breakdown`, `Project Health`, real `Knowledge & AI` snapshot). System health stays in the top-bar `HealthStatusPopover`.
- **Projects & Issues (`/projects`, `/projects/[projectId]`, `/issues`, `/issues/my`):** High-density tables with title-case headers, monogram avatars, URL-synced server-side filters, optimistic updates with rollback, and 4-column Kanban with drag-and-drop plus `AppSelect` keyboard alternative.
- **Issue Detail (`/issues/[issueId]`):** Two-column layout (`minmax(0,1fr)_296px`) with borderless editorial title, safe Markdown/GFM/KaTeX description rendering (`MarkdownContent`), `Activity` timeline with hairline connector, and single-row `AppSelect` properties panel (with assignee monograms and unsaved-changes guard).
- **Knowledge Base (`/knowledge`):** Primary focus on the semantic document directory and real workspace stats; upload dropzone lives in a header-triggered `DocumentUploadDialog` modal; inline errors and `Retry` actions stay visible for failed docs; mobile table displays a subtle right-edge fade hint for horizontal scrolling.
- **AI Assistant (`/ai-assistant`):** Full-height session-only chat grounded strictly in indexed documents via hybrid retrieval (`vector` + `FTS` + `RRF`), Markdown/GFM/KaTeX math rendering, copy actions, collapsible verbatim citations with `Open in Knowledge` links, and explicit `Insufficient evidence` banners.
- **Settings (`/settings`):** Sectioned navigation (`General`, `Members`, `Profile`, `Appearance`) showing only real backend-supported settings and role-gated actions (`owner` / `admin` / `member`).

---

## 5. Verification Checklist

Before closing any UI batch:
1. Run `npx tsc --noEmit`, `npm run lint` (0 errors/warnings), `npm test`, and `npm run build`.
2. Verify zero unintended native `<select>` elements or hardcoded color regressions.
3. Inspect rendered routes in Chrome across **dark and light themes**, **desktop (`1440×900`)** and **mobile (`390×844`)**, checking overflow, focus management, console errors, hydration warnings, and workspace isolation.
