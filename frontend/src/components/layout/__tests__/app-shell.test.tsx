import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppShell } from "@/components/layout/app-shell";
import { api } from "@/lib/api-client";
import { projectsApi } from "@/lib/api/projects";
import { useAuthStore } from "@/stores/auth-store";
import { useThemeStore } from "@/stores/theme-store";
import type { Project, User } from "@/types/api";

const pushMock = vi.fn();
const replaceMock = vi.fn();
let currentPathname = "/projects";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  usePathname: () => currentPathname,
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
    { id: "org-2", name: "Platform Ops", slug: "platform-ops", role: "member" },
  ],
};

const sampleProjects: Project[] = [
  {
    id: "proj-1",
    organization_id: "org-1",
    name: "Core API",
    key: "CORE",
    description: null,
    issue_count: 5,
    open_issue_count: 2,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

function renderShell(children: React.ReactNode = <p>Body content</p>) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0 },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <AppShell
        breadcrumb="Core API"
        breadcrumbs={[
          { label: "Projects", href: "/projects" },
          { label: "Core API" },
        ]}
      >
        {children}
      </AppShell>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  pushMock.mockReset();
  replaceMock.mockReset();
  currentPathname = "/projects";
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
  vi.spyOn(projectsApi, "list").mockResolvedValue(sampleProjects);
});

describe("Stage 2 AppShell, grouped nav, Command Palette, and HealthStatusPopover", () => {
  it("renders grouped navigation sections, active indicator, workspace monogram, and nested breadcrumbs", async () => {
    renderShell();

    // Grouped sidebar labels
    expect(screen.getByText("Overview")).toBeInTheDocument();
    expect(screen.getByText("Work")).toBeInTheDocument();
    expect(screen.getByText("Knowledge")).toBeInTheDocument();
    expect(screen.getByText("System")).toBeInTheDocument();

    // Active route has aria-current="page"
    const projectsLinks = screen.getAllByRole("link", { name: "Projects" });
    const sidebarProjectsLink = projectsLinks.find(
      (link) => link.getAttribute("aria-current") === "page",
    );
    expect(sidebarProjectsLink).toBeTruthy();

    // Workspace monogram badge ("EH" for Engineer Hub)
    expect(screen.getByText("EH")).toBeInTheDocument();

    // Nested breadcrumb trail
    expect(screen.getByLabelText("Breadcrumb")).toHaveTextContent(
      "Engineer Hub/Projects/Core API",
    );
  });

  it("opens Command Palette via Ctrl+K and Cmd+K, skips editable fields, navigates with keyboard, and closes on Escape", async () => {
    const user = userEvent.setup();
    renderShell(<input aria-label="Sample input" />);

    const sampleInput = await screen.findByLabelText("Sample input");
    sampleInput.focus();
    fireEvent.keyDown(sampleInput, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("dialog", { name: "Command palette" })).not.toBeInTheDocument();

    // Move focus outside input and open with Ctrl+K
    sampleInput.blur();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const palette = await screen.findByRole("dialog", { name: "Command palette" });
    expect(palette).toBeInTheDocument();

    // Escape closes cleanly
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Command palette" }),
      ).not.toBeInTheDocument();
    });

    // Cmd+K (Meta+K) also opens cleanly and runs filtered navigation via Enter
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    const searchInput = await screen.findByRole("combobox", {
      name: "Search commands",
    });
    await user.type(searchInput, "Knowledge Base");
    await user.keyboard("{Enter}");
    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/knowledge");
    });
  });

  it("opens HealthStatusPopover showing live API, PostgreSQL, and Redis health without mock data", async () => {
    const user = userEvent.setup();
    renderShell();

    const healthButton = await screen.findByRole("button", {
      name: /System health: all services healthy/i,
    });
    await user.click(healthButton);

    expect(await screen.findByText("System Health")).toBeInTheDocument();
    expect(screen.getByText("FastAPI Backend")).toBeInTheDocument();
    expect(screen.getByText("PostgreSQL (pgvector)")).toBeInTheDocument();
    expect(screen.getByText("Redis Cache")).toBeInTheDocument();
    expect(screen.getByText("OK (development)")).toBeInTheDocument();
  });

  it("shows Offline status cleanly when backend health probe fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "health").mockRejectedValueOnce(new Error("Connection refused"));
    renderShell();

    const healthButton = await screen.findByRole("button", {
      name: /System health: backend unreachable/i,
    });
    await user.click(healthButton);

    expect(await screen.findByText("Unreachable")).toBeInTheDocument();
    expect(screen.getAllByText("Offline")).toHaveLength(2);
    expect(screen.getByText("Check DB")).toBeInTheDocument();
    expect(screen.getByText("Check Redis")).toBeInTheDocument();
  });

  it("ignores Ctrl+K and Meta+K shortcuts from hidden cached AppShell instances", async () => {
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: 0 },
        mutations: { retry: false },
      },
    });
    render(
      <QueryClientProvider client={client}>
        <div style={{ display: "none" }}>
          <AppShell breadcrumb="Cached">
            <p>Hidden route</p>
          </AppShell>
        </div>
        <AppShell breadcrumb="Active">
          <p>Active route</p>
        </AppShell>
      </QueryClientProvider>,
    );

    fireEvent.keyDown(window, { key: "k", metaKey: true });
    await waitFor(() => {
      expect(
        screen.getAllByRole("dialog", { name: "Command palette" }),
      ).toHaveLength(1);
    });
  });
});
