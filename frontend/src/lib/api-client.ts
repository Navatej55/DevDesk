import { env } from "@/lib/env";
import { useAuthStore } from "@/stores/auth-store";
import type {
  HealthData,
  InvitationPreview,
  Organization,
  OrganizationMember,
  PendingUserInvitation,
  TokenResponse,
  User,
  WorkspaceInvitation,
} from "@/types/api";

export class ApiRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
  }
}

interface RequestOptions extends Omit<RequestInit, "body"> {
  token?: string | null;
  body?: unknown;
  skipAuthRefresh?: boolean;
}

let refreshPromise: Promise<TokenResponse | null> | null = null;

export function hasSessionHint(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie
    .split(";")
    .some((cookie) => cookie.trim().startsWith("devdesk_has_session="));
}

export async function restoreSessionIfHinted(): Promise<TokenResponse | null> {
  if (!hasSessionHint()) {
    useAuthStore.getState().setSessionChecked(true);
    return null;
  }
  return refreshSessionToken();
}

export async function refreshSessionToken(): Promise<TokenResponse | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await fetch(`${env.apiUrl}/auth/refresh`, {
          method: "POST",
          credentials: "include",
          cache: "no-store",
        });
        if (!response.ok) {
          useAuthStore.getState().clearSession();
          return null;
        }
        const data = (await response.json()) as TokenResponse;
        useAuthStore.getState().setSession(data.access_token, data.user);
        return data;
      } catch {
        useAuthStore.getState().setSessionChecked(true);
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export async function apiFetch<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { token, body, headers, skipAuthRefresh = false, ...rest } = options;

  const execute = async (bearerToken?: string | null): Promise<Response> => {
    const requestHeaders = new Headers(headers);
    if (body !== undefined && !requestHeaders.has("Content-Type")) {
      requestHeaders.set("Content-Type", "application/json");
    }
    if (bearerToken) {
      requestHeaders.set("Authorization", `Bearer ${bearerToken}`);
    }

    return fetch(`${env.apiUrl}${path}`, {
      ...rest,
      headers: requestHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
  };

  let response = await execute(token);

  if (response.status === 401 && token && !skipAuthRefresh) {
    const refreshed = await refreshSessionToken();
    if (refreshed) {
      response = await execute(refreshed.access_token);
    }
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const errorData = (await response.json()) as { detail?: string };
      if (typeof errorData.detail === "string") {
        message = errorData.detail;
      }
    } catch {
      // Ignore JSON parse errors on empty error bodies
    }
    throw new ApiRequestError(message, response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const api = {
  health: () => apiFetch<HealthData>("/health"),

  register: (payload: {
    email: string;
    password: string;
    full_name: string;
    organization_name: string;
  }) =>
    apiFetch<TokenResponse>("/auth/register", {
      method: "POST",
      credentials: "include",
      skipAuthRefresh: true,
      body: payload,
    }),

  login: (payload: { email: string; password: string }) =>
    apiFetch<TokenResponse>("/auth/login", {
      method: "POST",
      credentials: "include",
      skipAuthRefresh: true,
      body: payload,
    }),

  logout: (token: string | null) =>
    apiFetch<void>("/auth/logout", {
      method: "POST",
      token,
      credentials: "include",
      skipAuthRefresh: true,
    }),

  me: (token: string) => apiFetch<User>("/auth/me", { token }),

  updateProfile: (token: string, payload: { full_name: string }) =>
    apiFetch<User>("/auth/me", {
      method: "PATCH",
      token,
      body: payload,
    }),

  listOrganizations: (token: string) =>
    apiFetch<Organization[]>("/orgs", { token }),

  createOrganization: (token: string, payload: { name: string }) =>
    apiFetch<Organization>("/orgs", {
      method: "POST",
      token,
      body: payload,
    }),

  updateOrganization: (
    token: string,
    orgId: string,
    payload: { name: string },
  ) =>
    apiFetch<Organization>(`/orgs/${orgId}`, {
      method: "PATCH",
      token,
      body: payload,
    }),

  deleteOrganization: (token: string, orgId: string) =>
    apiFetch<void>(`/orgs/${orgId}`, {
      method: "DELETE",
      token,
    }),

  listMembers: (token: string, orgId: string) =>
    apiFetch<OrganizationMember[]>(`/orgs/${orgId}/members`, { token }),

  addMember: (
    token: string,
    orgId: string,
    payload: { email: string; role: "admin" | "member" },
  ) =>
    apiFetch<OrganizationMember>(`/orgs/${orgId}/members`, {
      method: "POST",
      token,
      body: payload,
    }),

  updateMemberRole: (
    token: string,
    orgId: string,
    userId: string,
    payload: { role: "owner" | "admin" | "member" },
  ) =>
    apiFetch<OrganizationMember>(`/orgs/${orgId}/members/${userId}`, {
      method: "PATCH",
      token,
      body: payload,
    }),

  removeMember: (token: string, orgId: string, userId: string) =>
    apiFetch<void>(`/orgs/${orgId}/members/${userId}`, {
      method: "DELETE",
      token,
    }),

  listInvitations: (token: string, orgId: string) =>
    apiFetch<WorkspaceInvitation[]>(`/orgs/${orgId}/invitations`, { token }),

  createInvitation: (
    token: string,
    orgId: string,
    payload: { email: string; role: "admin" | "member" },
  ) =>
    apiFetch<WorkspaceInvitation>(`/orgs/${orgId}/invitations`, {
      method: "POST",
      token,
      body: payload,
    }),

  revokeInvitation: (token: string, orgId: string, invitationId: string) =>
    apiFetch<void>(`/orgs/${orgId}/invitations/${invitationId}`, {
      method: "DELETE",
      token,
    }),

  previewInvitation: (inviteToken: string) =>
    apiFetch<InvitationPreview>(`/invitations/${inviteToken}`),

  acceptInvitationRegister: (
    inviteToken: string,
    payload: { full_name: string; password: string },
  ) =>
    apiFetch<TokenResponse>(`/invitations/${inviteToken}/register`, {
      method: "POST",
      credentials: "include",
      skipAuthRefresh: true,
      body: payload,
    }),

  acceptInvitationAuthenticated: (authToken: string, inviteToken: string) =>
    apiFetch<Organization>(`/invitations/${inviteToken}/accept`, {
      method: "POST",
      token: authToken,
    }),

  listMyPendingInvitations: (authToken: string) =>
    apiFetch<PendingUserInvitation[]>("/invitations/pending", {
      token: authToken,
    }),

  declineInvitation: (authToken: string, inviteToken: string) =>
    apiFetch<void>(`/invitations/${inviteToken}/decline`, {
      method: "POST",
      token: authToken,
    }),
};
