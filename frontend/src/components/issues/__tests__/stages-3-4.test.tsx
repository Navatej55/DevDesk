import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import DashboardPage from "@/app/page";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { IssueFiltersBar } from "@/components/issues/issue-filters-bar";
import { IssuePropertiesPanel } from "@/components/issues/issue-properties-panel";
import { KanbanBoard } from "@/components/projects/kanban-board";
import { MarkdownContent } from "@/features/ai-assistant/components/markdown-content";
import { documentsApi } from "@/features/knowledge/api/documents";
import { api, ApiRequestError } from "@/lib/api-client";
import { issuesApi } from "@/lib/api/issues";
import { projectsApi } from "@/lib/api/projects";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";
import { useThemeStore } from "@/stores/theme-store";
import type {
  DocumentItem,
  Issue,
  OrganizationMember,
  Project,
  User,
} from "@/types/api";

const pushMock = vi.fn();
const replaceMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const testUser: User = {
  id: "user-1",
  email: "dev@devdesk.local",
  full_name: "Dev Engineer",
  is_active: true,
  organizations: [
    { id: "org-1", name: "Engineer Hub", slug: "engineer-hub", role: "owner" },
  ],
};

const sampleMembers: OrganizationMember[] = [
  {
    user_id: "user-1",
    email: "dev@devdesk.local",
    full_name: "Dev Engineer",
    role: "owner",
    joined_at: "2026-12-01T00:00:00Z",
  },
  {
    user_id: "user-2",
    email: "alex@devdesk.local",
    full_name: "Alex Rivera",
    role: "member",
    joined_at: "2026-12-02T00:00:00Z",
  },
];

const sampleProject: Project = {
  id: "proj-1",
  organization_id: "org-1",
  name: "Core API",
  key: "CORE",
  description: "Primary backend services",
  issue_count: 2,
  open_issue_count: 1,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-10T00:00:00Z",
};

const sampleIssue: Issue = {
  id: "issue-1",
  organization_id: "org-1",
  project_id: "proj-1",
  issue_number: 1,
  issue_key: "CORE-1",
  title: "Fix token rotation race",
  description: "Concurrent refresh requests invalidate active sessions.",
  type: "bug",
  status: "todo",
  priority: "urgent",
  project: { id: "proj-1", name: "Core API", key: "CORE" },
  reporter: { id: "user-1", full_name: "Dev Engineer", email: "dev@devdesk.local" },
  assignee: { id: "user-1", full_name: "Dev Engineer", email: "dev@devdesk.local" },
  comment_count: 2,
  created_at: "2026-12-10T00:00:00Z",
  updated_at: "2026-12-15T00:00:00Z",
};

const sampleDoc: DocumentItem = {
  id: "doc-1",
  organization_id: "org-1",
  project_id: null,
  title: "Architecture Runbook",
  file_key: "orgs/org-1/runbook.pdf",
  mime_type: "application/pdf",
  file_size_bytes: 102400,
  status: "indexed",
  error_message: null,
  processing_version: 1,
  chunk_count: 12,
  indexed_at: "2026-12-14T00:00:00Z",
  processing_started_at: null,
  processing_lease_expires_at: null,
  embedding_provider: "gemini",
  embedding_model: "gemini-embedding-2",
  embedding_dimension: 1536,
  uploaded_by: "user-1",
  project: null,
  uploader: { id: "user-1", full_name: "Dev Engineer", email: "dev@devdesk.local" },
  created_at: "2026-12-14T00:00:00Z",
  updated_at: "2026-12-14T00:00:00Z",
};

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0 },
      mutations: { retry: false },
    },
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  pushMock.mockReset();
  replaceMock.mockReset();
  useAuthStore.setState({
    token: "test-token",
    user: testUser,
    activeOrgId: "org-1",
    hasHydrated: true,
    sessionChecked: true,
  });
  useThemeStore.setState({ theme: "dark" });

  vi.spyOn(api, "me").mockResolvedValue(testUser);
  vi.spyOn(api, "health").mockResolvedValue({
    status: "ok",
    app_name: "DevDesk",
    environment: "development",
    database: "connected",
    redis: "connected",
  });
  vi.spyOn(api, "listMembers").mockResolvedValue(sampleMembers);
  vi.spyOn(api, "listMyPendingInvitations").mockResolvedValue([]);
  vi.spyOn(projectsApi, "list").mockResolvedValue([sampleProject]);
  vi.spyOn(issuesApi, "stats").mockResolvedValue({
    total_issues: 2,
    open_issues: 1,
    assigned_to_me_open: 1,
  });
  vi.spyOn(issuesApi, "list").mockResolvedValue({
    items: [sampleIssue],
    total: 1,
    limit: 100,
    offset: 0,
  });
  vi.spyOn(documentsApi, "list").mockResolvedValue({
    items: [
      sampleDoc,
      { ...sampleDoc, id: "doc-2", status: "pending", title: "Draft Spec" },
      { ...sampleDoc, id: "doc-3", status: "failed", title: "Corrupt PDF" },
    ],
    total: 3,
    limit: 100,
    offset: 0,
  });
});

describe("Stages 3 & 4 redesigned workflows", () => {
  it("renders IssueFiltersBar with AppSelect comboboxes, applies status filter, and clears filters", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <IssueFiltersBar
        filters={{ q: "token", status: "todo", limit: 20, offset: 20 }}
        onChange={onChange}
        projects={[sampleProject]}
        members={sampleMembers}
        showProjectFilter
        showAssigneeFilter
      />,
    );

    const statusTrigger = screen.getByRole("combobox", {
      name: "Filter by status",
    });
    await user.click(statusTrigger);
    await user.click(await screen.findByRole("option", { name: "In Progress" }));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ status: "in_progress", offset: 0 }),
    );

    await user.click(screen.getByRole("button", { name: /Clear/i }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        q: undefined,
        status: undefined,
        priority: undefined,
        type: undefined,
        project_id: undefined,
        assignee_id: undefined,
        offset: 0,
      }),
    );
  });

  it("validates CreateIssueDialog and submits values chosen through AppSelect Controllers", async () => {
    const user = userEvent.setup();
    const createSpy = vi.spyOn(issuesApi, "create").mockResolvedValue({
      ...sampleIssue,
      id: "issue-2",
      issue_key: "CORE-2",
      title: "Add rate limiting",
    });
    const onOpenChange = vi.fn();
    const client = makeQueryClient();

    render(
      <QueryClientProvider client={client}>
        <CreateIssueDialog open onOpenChange={onOpenChange} />
      </QueryClientProvider>,
    );

    const submitButton = await screen.findByRole("button", {
      name: "Create issue",
    });
    await user.click(submitButton);
    expect(
      await screen.findByText("Title must be at least 2 characters"),
    ).toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();

    await user.type(
      screen.getByLabelText("Title"),
      "Add rate limiting",
    );

    await user.click(screen.getByRole("combobox", { name: "Type" }));
    await user.click(await screen.findByRole("option", { name: "Bug" }));

    await user.click(screen.getByRole("combobox", { name: "Priority" }));
    await user.click(await screen.findByRole("option", { name: "High" }));

    await user.click(screen.getByRole("combobox", { name: "Assignee" }));
    await user.click(
      await screen.findByRole("option", { name: "Alex Rivera" }),
    );

    await user.click(submitButton);

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith("test-token", "org-1", "proj-1", {
        title: "Add rate limiting",
        description: null,
        type: "bug",
        status: "todo",
        priority: "high",
        assignee_id: "user-2",
      });
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  it("renders single-row AppSelect properties in IssuePropertiesPanel and rolls back cache on update error", async () => {
    const user = userEvent.setup();
    const client = makeQueryClient();
    client.setQueryData(queryKeys.issues.detail("org-1", "issue-1"), sampleIssue);

    const updateSpy = vi
      .spyOn(issuesApi, "update")
      .mockRejectedValueOnce(new ApiRequestError("Conflict saving status", 409));

    render(
      <QueryClientProvider client={client}>
        <IssuePropertiesPanel
          issue={sampleIssue}
          orgId="org-1"
          canDelete={false}
          onDeleted={vi.fn()}
        />
      </QueryClientProvider>,
    );

    // Exactly 4 comboboxes (Status, Priority, Type, Assignee) — zero duplicate badge+select controls.
    expect(screen.getAllByRole("combobox")).toHaveLength(4);

    const statusTrigger = screen.getByRole("combobox", { name: "Status" });
    await user.click(statusTrigger);
    await user.click(await screen.findByRole("option", { name: "Done" }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith("test-token", "org-1", "issue-1", {
        status: "done",
      });
      expect(
        client.getQueryData<Issue>(queryKeys.issues.detail("org-1", "issue-1"))
          ?.status,
      ).toBe("todo");
    });
  });

  it("supports AppSelect status updates and column quick-add in KanbanBoard", async () => {
    const user = userEvent.setup();
    const onStatusChange = vi.fn();
    const onCreateInColumn = vi.fn();

    render(
      <KanbanBoard
        issues={[sampleIssue]}
        isLoading={false}
        onStatusChange={onStatusChange}
        onCreateInColumn={onCreateInColumn}
      />,
    );

    const quickAdd = screen.getByRole("button", {
      name: "Add issue to In Review",
    });
    await user.click(quickAdd);
    expect(onCreateInColumn).toHaveBeenCalledWith("in_review");

    const cardStatus = screen.getByRole("combobox", {
      name: "Status for CORE-1",
    });
    await user.click(cardStatus);
    await user.click(await screen.findByRole("option", { name: "In Progress" }));

    expect(onStatusChange).toHaveBeenCalledWith(sampleIssue, "in_progress");
  });

  it("renders Command Center Dashboard with real Knowledge snapshot and without legacy SystemStatus section", async () => {
    const client = makeQueryClient();

    render(
      <QueryClientProvider client={client}>
        <DashboardPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("My Focus")).toBeInTheDocument();
    expect(screen.getByText("Triage Queue")).toBeInTheDocument();
    expect(screen.getByText("Recently Updated")).toBeInTheDocument();
    expect(screen.getByText("Project Health")).toBeInTheDocument();
    expect(screen.getByText("Knowledge & AI")).toBeInTheDocument();

    // Real counts from mocked documentsApi.list: 1 indexed, 1 pending ("In Queue"), 1 failed
    expect(await screen.findByText("Indexed")).toBeInTheDocument();
    expect(screen.getByText("In Queue")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getAllByText("CORE-1").length).toBeGreaterThanOrEqual(1);

    // Legacy large dashboard SystemStatus card is removed (lives in top-bar HealthStatusPopover)
    expect(screen.queryByText("System Status")).not.toBeInTheDocument();
  });

  it("renders issue description Markdown safely with inline code, bold text, lists, and sanitized links", () => {
    const md = [
      "Document stays in `failed` state after retry.",
      "",
      "**Acceptance criteria:**",
      "- Preserve error details",
      "- See [Docs](https://example.com/docs)",
      "- Block [Evil](javascript:alert(1))",
    ].join("\n");

    const { container } = render(<MarkdownContent content={md} />);

    expect(screen.getByText("failed").tagName).toBe("CODE");
    expect(screen.getByText("Acceptance criteria:").tagName).toBe("STRONG");
    expect(screen.getByText("Preserve error details").tagName).toBe("LI");

    const safeLink = screen.getByRole("link", { name: "Docs" });
    expect(safeLink).toHaveAttribute("href", "https://example.com/docs");
    expect(safeLink).toHaveAttribute("rel", "noopener noreferrer");

    expect(screen.queryByRole("link", { name: "Evil" })).not.toBeInTheDocument();
    expect(container.querySelector("a[href^='javascript:']")).toBeNull();
  });
});
