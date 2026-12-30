import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import InvitePage from "@/app/invite/[token]/page";
import LoginPage from "@/app/login/page";
import RegisterPage from "@/app/register/page";
import SettingsPage from "@/app/settings/page";
import { AppSelect } from "@/components/ui/app-select";
import { api, ApiRequestError } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";
import { useThemeStore } from "@/stores/theme-store";
import type { OrganizationMember, User } from "@/types/api";

const replaceMock = vi.fn();
const pushMock = vi.fn();
let mockParams: { token?: string } = { token: "invite-123" };

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: pushMock }),
  usePathname: () => "/settings",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => mockParams,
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

const ownerUser: User = {
  id: "user-1",
  email: "owner@devdesk.local",
  full_name: "Teja Owner",
  is_active: true,
  organizations: [
    { id: "org-1", name: "EngineerHub", slug: "engineerhub", role: "owner" },
    { id: "org-2", name: "ZeroLatency", slug: "zerolatency", role: "member" },
  ],
};

const sampleMembers: OrganizationMember[] = [
  {
    user_id: "user-1",
    email: "owner@devdesk.local",
    full_name: "Teja Owner",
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
  replaceMock.mockReset();
  pushMock.mockReset();
  mockParams = { token: "invite-123" };
  useThemeStore.setState({ theme: "dark" });
  useAuthStore.setState({
    token: "test-jwt",
    user: ownerUser,
    activeOrgId: "org-1",
    hasHydrated: true,
    sessionChecked: true,
  });

  vi.spyOn(api, "me").mockResolvedValue(ownerUser);
  vi.spyOn(api, "health").mockResolvedValue({
    status: "ok",
    app_name: "DevDesk",
    environment: "development",
    database: "connected",
    redis: "connected",
  });
  vi.spyOn(api, "listMembers").mockResolvedValue(sampleMembers);
  vi.spyOn(api, "listInvitations").mockResolvedValue([]);
});

describe("Batch 2: Settings, Auth, Invite, and AppSelect monograms", () => {
  it("switches Settings sections, updates member role via AppSelect, invites member, and toggles theme", async () => {
    const user = userEvent.setup();
    const roleSpy = vi
      .spyOn(api, "updateMemberRole")
      .mockResolvedValue({ ...sampleMembers[1], role: "admin" });
    const inviteSpy = vi.spyOn(api, "createInvitation").mockResolvedValue({
      id: "inv-1",
      organization_id: "org-1",
      email: "new@devdesk.local",
      role: "admin",
      status: "pending",
      token: "tok-xyz",
      invite_url: "http://localhost:3000/invite/tok-xyz",
      expires_at: "2026-12-30T00:00:00Z",
      created_at: "2026-12-25T00:00:00Z",
    });

    const { container } = render(
      <QueryClientProvider client={makeClient()}>
        <SettingsPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Workspace Identity")).toBeInTheDocument();
    expect(container.querySelectorAll("select")).toHaveLength(0);

    // Switch to Members section and update role via AppSelect
    await user.click(screen.getByRole("button", { name: /Members/i }));
    const roleTrigger = await screen.findByRole("combobox", {
      name: "Role for Sai Navatej",
    });
    await user.click(roleTrigger);
    await user.click(await screen.findByRole("option", { name: /Admin/i }));
    await waitFor(() => {
      expect(roleSpy).toHaveBeenCalledWith("test-jwt", "org-1", "user-2", {
        role: "admin",
      });
    });

    // Open Invite Member dialog and submit with AppSelect role picker
    await user.click(screen.getByRole("button", { name: "Invite member" }));
    await user.type(screen.getByLabelText("Teammate email"), "new@devdesk.local");
    await user.click(
      screen.getByRole("combobox", { name: "Invitation role" }),
    );
    await user.click(await screen.findByRole("option", { name: /Admin/i }));
    await user.click(screen.getByRole("button", { name: "Create invite link" }));
    await waitFor(() => {
      expect(inviteSpy).toHaveBeenCalledWith("test-jwt", "org-1", {
        email: "new@devdesk.local",
        role: "admin",
      });
      expect(
        screen.getByDisplayValue("http://localhost:3000/invite/tok-xyz"),
      ).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: "Done" }));

    // Switch to Appearance section and toggle theme via SegmentedControl
    await user.click(screen.getByRole("button", { name: /Appearance/i }));
    await user.click(screen.getByRole("button", { name: "Light" }));
    expect(useThemeStore.getState().theme).toBe("light");
  });

  it("hides owner-only Danger Zone and invite controls when role is member", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ activeOrgId: "org-2" });

    render(
      <QueryClientProvider client={makeClient()}>
        <SettingsPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Workspace Identity")).toBeInTheDocument();
    expect(screen.queryByText("Danger Zone")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Members/i }));
    expect(
      screen.queryByRole("button", { name: "Invite member" }),
    ).not.toBeInTheDocument();
  });

  it("validates Login and Register forms and shows semantic API errors", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      token: null,
      user: null,
      hasHydrated: true,
      sessionChecked: true,
    });
    vi.spyOn(api, "login").mockRejectedValueOnce(
      new ApiRequestError("Invalid email or password", 401),
    );

    const { unmount } = render(
      <QueryClientProvider client={makeClient()}>
        <LoginPage />
      </QueryClientProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(
      await screen.findByText("Enter a valid email address"),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText("Work email"), "bad@devdesk.local");
    await user.type(screen.getByLabelText("Password"), "wrongpass");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid email or password",
    );
    unmount();

    render(
      <QueryClientProvider client={makeClient()}>
        <RegisterPage />
      </QueryClientProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Create workspace" }));
    expect(
      await screen.findByText("Full name must be at least 2 characters"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Password must be at least 8 characters"),
    ).toBeInTheDocument();
  });

  it("renders Invitation unavailable and email mismatch states cleanly", async () => {
    vi.spyOn(api, "previewInvitation").mockRejectedValueOnce(
      new ApiRequestError("Not found", 404),
    );

    const { unmount } = render(
      <QueryClientProvider client={makeClient()}>
        <InvitePage />
      </QueryClientProvider>,
    );
    expect(
      await screen.findByText("Invitation unavailable"),
    ).toBeInTheDocument();
    unmount();

    vi.spyOn(api, "previewInvitation").mockResolvedValueOnce({
      organization_name: "Acme Ops",
      organization_slug: "acme-ops",
      email: "other@devdesk.local",
      role: "member",
      status: "pending",
      is_expired: false,
      expires_at: "2026-12-30T00:00:00Z",
      user_exists: true,
    });

    render(
      <QueryClientProvider client={makeClient()}>
        <InvitePage />
      </QueryClientProvider>,
    );
    expect(
      await screen.findByText(/Sign out & switch account/i),
    ).toBeInTheDocument();
  });

  it("toggles password visibility on Login, Register, and Invitation Acceptance", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      token: null,
      user: null,
      hasHydrated: true,
      sessionChecked: true,
    });

    const { unmount: unmountLogin } = render(
      <QueryClientProvider client={makeClient()}>
        <LoginPage />
      </QueryClientProvider>,
    );
    const loginPw = screen.getByLabelText("Password");
    expect(loginPw).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(loginPw).toHaveAttribute("type", "text");
    expect(
      screen.getByRole("button", { name: "Hide password" }),
    ).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(loginPw).toHaveAttribute("type", "password");
    unmountLogin();

    const { unmount: unmountRegister } = render(
      <QueryClientProvider client={makeClient()}>
        <RegisterPage />
      </QueryClientProvider>,
    );
    const regPw = screen.getByLabelText("Password");
    expect(regPw).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(regPw).toHaveAttribute("type", "text");
    unmountRegister();

    vi.spyOn(api, "previewInvitation").mockResolvedValueOnce({
      organization_name: "Acme Ops",
      organization_slug: "acme-ops",
      email: "newbie@devdesk.local",
      role: "member",
      status: "pending",
      is_expired: false,
      expires_at: "2026-12-30T00:00:00Z",
      user_exists: false,
    });

    render(
      <QueryClientProvider client={makeClient()}>
        <InvitePage />
      </QueryClientProvider>,
    );
    const invitePw = await screen.findByLabelText("Create password");
    expect(invitePw).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(invitePw).toHaveAttribute("type", "text");
  });

  it("renders avatarText monograms in AppSelect trigger and options", async () => {
    const user = userEvent.setup();
    render(
      <AppSelect
        ariaLabel="Assignee"
        value="u-1"
        onValueChange={vi.fn()}
        options={[
          { value: "", label: "Unassigned" },
          { value: "u-1", label: "Sai Navatej", avatarText: "SN" },
        ]}
      />,
    );

    const trigger = screen.getByRole("combobox", { name: "Assignee" });
    expect(trigger).toHaveTextContent("SN");
    await user.click(trigger);
    expect(await screen.findByRole("option", { name: /Sai Navatej/i })).toHaveTextContent(
      "SN",
    );
  });
});
