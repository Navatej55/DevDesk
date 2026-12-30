import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WorkspaceIssuesView } from "@/components/issues/workspace-issues-view";
import { ProjectFormDialog } from "@/components/projects/project-dialogs";
import { api, ApiRequestError } from "@/lib/api-client";
import { issuesApi } from "@/lib/api/issues";
import { projectsApi } from "@/lib/api/projects";
import { useAuthStore } from "@/stores/auth-store";
import type { OrganizationMember, Project, User } from "@/types/api";

let mockPathname = "/issues";
let mockSearch = "";

const replaceMock = vi.fn((href: string) => {
  const [path, qs] = href.split("?");
  mockPathname = path;
  mockSearch = qs ?? "";
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
  usePathname: () => mockPathname,
  useSearchParams: () => new URLSearchParams(mockSearch),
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
  email: "teja@devdesk.local",
  full_name: "Teja",
  is_active: true,
  organizations: [
    { id: "org-1", name: "EngineerHub", slug: "engineerhub", role: "owner" },
    { id: "org-2", name: "ZeroLatency", slug: "zerolatency", role: "member" },
  ],
};

const org1Projects: Project[] = [
  {
    id: "proj-1",
    organization_id: "org-1",
    name: "Knowledge Engine",
    key: "RAG",
    description: null,
    issue_count: 7,
    open_issue_count: 6,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

const org1Members: OrganizationMember[] = [
  {
    user_id: "user-1",
    email: "teja@devdesk.local",
    full_name: "Teja",
    role: "owner",
    joined_at: "2026-12-01T00:00:00Z",
  },
  {
    user_id: "user-2",
    email: "sai@devdesk.local",
    full_name: "Sai Navatej",
    role: "member",
    joined_at: "2026-12-02T00:00:00Z",
  },
];

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0 },
      mutations: { retry: false },
    },
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  mockPathname = "/issues";
  mockSearch = "";
  replaceMock.mockClear();

  useAuthStore.setState({
    token: "test-jwt",
    user: testUser,
    activeOrgId: "org-1",
    hasHydrated: true,
    sessionChecked: true,
  });

  vi.spyOn(api, "me").mockResolvedValue(testUser);
  vi.spyOn(api, "health").mockResolvedValue({
    status: "ok",
    app_name: "DevDesk",
    environment: "development",
    database: "connected",
    redis: "connected",
  });
  vi.spyOn(api, "listMembers").mockResolvedValue(org1Members);
  vi.spyOn(projectsApi, "list").mockResolvedValue(org1Projects);
  vi.spyOn(issuesApi, "stats").mockResolvedValue({
    total_issues: 5,
    open_issues: 4,
    assigned_to_me_open: 2,
  });
  vi.spyOn(issuesApi, "list").mockResolvedValue({
    items: [],
    total: 0,
    limit: 20,
    offset: 0,
  });
});

describe("Issue filter persistence & UX regression fixes", () => {
  it("persists filters, search, sort, and All-Issues assignee across /issues <-> /issues/my while omitting offset", async () => {
    const user = userEvent.setup();
    const client = makeClient();
    const { rerender, unmount } = render(
      <QueryClientProvider client={client}>
        <WorkspaceIssuesView mode="all" />
      </QueryClientProvider>,
    );

    // Select status, priority, assignee, and enter a search query on /issues
    await user.click(
      await screen.findByRole("combobox", { name: "Filter by status" }),
    );
    await user.click(await screen.findByRole("option", { name: "In Progress" }));

    mockSearch = "status=in_progress&offset=20";
    rerender(
      <QueryClientProvider client={client}>
        <WorkspaceIssuesView mode="all" />
      </QueryClientProvider>,
    );

    await user.click(screen.getByRole("combobox", { name: "Filter by priority" }));
    await user.click(await screen.findByRole("option", { name: "High" }));

    mockSearch = "status=in_progress&priority=high&offset=20";
    rerender(
      <QueryClientProvider client={client}>
        <WorkspaceIssuesView mode="all" />
      </QueryClientProvider>,
    );

    await user.click(
      await screen.findByRole("combobox", { name: "Filter by assignee" }),
    );
    await user.click(await screen.findByRole("option", { name: "Sai Navatej" }));

    mockSearch = "status=in_progress&priority=high&assignee_id=user-2&offset=20";
    rerender(
      <QueryClientProvider client={client}>
        <WorkspaceIssuesView mode="all" />
      </QueryClientProvider>,
    );

    // Type search query and navigate immediately (within <250ms debounce)
    const searchInput = screen.getByLabelText(
      "Search issues by title or description",
    );
    await user.type(searchInput, "refresh");
    unmount();

    // Navigate to bare /issues/my
    mockPathname = "/issues/my";
    mockSearch = "";
    replaceMock.mockClear();

    const myView = render(
      <QueryClientProvider client={client}>
        <WorkspaceIssuesView mode="my" />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith(
        "/issues/my?status=in_progress&priority=high&q=refresh",
        { scroll: false },
      );
    });
    expect(replaceMock.mock.calls[0][0]).not.toContain("assignee_id=");
    expect(replaceMock.mock.calls[0][0]).not.toContain("offset=");

    // Now navigate back to bare /issues — assignee_id=user-2 must still be restored!
    myView.unmount();
    mockPathname = "/issues";
    mockSearch = "";
    replaceMock.mockClear();

    render(
      <QueryClientProvider client={client}>
        <WorkspaceIssuesView mode="all" />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith(
        "/issues?status=in_progress&priority=high&assignee_id=user-2&q=refresh",
        { scroll: false },
      );
    });
  });

  it("clears persisted filters on Clear and isolates filters between organizations", async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem(
      "devdesk:issues-filters:org-1",
      JSON.stringify({ status: "in_progress", priority: "high", q: "token" }),
    );
    mockPathname = "/issues";
    mockSearch = "status=in_progress&priority=high&q=token";

    const client = makeClient();
    const { rerender } = render(
      <QueryClientProvider client={client}>
        <WorkspaceIssuesView mode="all" />
      </QueryClientProvider>,
    );

    // Clear removes saved filters from org-1
    await user.click(await screen.findByRole("button", { name: "Clear" }));
    expect(
      window.sessionStorage.getItem("devdesk:issues-filters:org-1"),
    ).toBeNull();

    // Seed org-1 & org-2 filters separately, then switch org-1 -> org-2
    window.sessionStorage.setItem(
      "devdesk:issues-filters:org-1",
      JSON.stringify({ status: "todo", q: "alpha" }),
    );
    window.sessionStorage.setItem(
      "devdesk:issues-filters:org-2",
      JSON.stringify({ priority: "urgent", q: "latency" }),
    );
    mockSearch = "status=todo&q=alpha";
    replaceMock.mockClear();

    rerender(
      <QueryClientProvider client={client}>
        <WorkspaceIssuesView mode="all" />
      </QueryClientProvider>,
    );

    act(() => {
      useAuthStore.getState().setActiveOrgId("org-2");
    });

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith(
        "/issues?priority=urgent&q=latency",
        { scroll: false },
      );
    });
  });

  it("restores filters when a kept-alive /issues instance is revealed again without remounting", async () => {
    window.sessionStorage.setItem(
      "devdesk:issues-filters:org-1",
      JSON.stringify({ status: "in_progress", priority: "high", q: "token" }),
    );
    mockPathname = "/issues";
    mockSearch = "status=in_progress&priority=high&q=token";

    const client = makeClient();
    const { rerender } = render(
      <QueryClientProvider client={client}>
        <WorkspaceIssuesView mode="all" />
      </QueryClientProvider>,
    );

    // Simulate Next.js <Activity> hiding /issues while visiting /issues/my
    mockPathname = "/issues/my";
    mockSearch = "";
    replaceMock.mockClear();
    rerender(
      <QueryClientProvider client={client}>
        <WorkspaceIssuesView mode="all" />
      </QueryClientProvider>,
    );
    expect(replaceMock).not.toHaveBeenCalled();

    // Simulate clicking bare sidebar link back to /issues (same mounted instance revealed!)
    mockPathname = "/issues";
    mockSearch = "";
    replaceMock.mockClear();
    rerender(
      <QueryClientProvider client={client}>
        <WorkspaceIssuesView mode="all" />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith(
        "/issues?status=in_progress&priority=high&q=token",
        { scroll: false },
      );
    });
  });

  it("ignores URL/storage sync when rendered as an inactive cached route", async () => {
    window.sessionStorage.setItem(
      "devdesk:issues-filters:org-1",
      JSON.stringify({ status: "done" }),
    );
    mockPathname = "/issues/my";
    mockSearch = "";
    replaceMock.mockClear();

    render(
      <QueryClientProvider client={makeClient()}>
        <WorkspaceIssuesView mode="all" />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(replaceMock).not.toHaveBeenCalled();
    });
    expect(
      window.sessionStorage.getItem("devdesk:issues-filters:org-1"),
    ).toContain("done");
  });

  it("resets stale out-of-bounds pagination offset automatically", async () => {
    mockPathname = "/issues";
    mockSearch = "offset=20";
    vi.spyOn(issuesApi, "list").mockResolvedValue({
      items: [],
      total: 5,
      limit: 20,
      offset: 20,
    });

    render(
      <QueryClientProvider client={makeClient()}>
        <WorkspaceIssuesView mode="all" />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/issues", { scroll: false });
    });
  });

  it("clears stale server errors in ProjectFormDialog when reopened after Cancel", async () => {
    const user = userEvent.setup();
    vi.spyOn(projectsApi, "create").mockRejectedValueOnce(
      new ApiRequestError("Project key 'RAG' already exists", 409),
    );
    const client = makeClient();
    const onOpenChange = vi.fn();

    const { rerender } = render(
      <QueryClientProvider client={client}>
        <ProjectFormDialog open onOpenChange={onOpenChange} />
      </QueryClientProvider>,
    );

    await user.type(screen.getByLabelText("Project name"), "Duplicate Proj");
    await user.type(screen.getByLabelText("Project key"), "RAG");
    await user.click(screen.getByRole("button", { name: "Create project" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Project key 'RAG' already exists",
    );

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);

    rerender(
      <QueryClientProvider client={client}>
        <ProjectFormDialog open={false} onOpenChange={onOpenChange} />
      </QueryClientProvider>,
    );
    rerender(
      <QueryClientProvider client={client}>
        <ProjectFormDialog open onOpenChange={onOpenChange} />
      </QueryClientProvider>,
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
