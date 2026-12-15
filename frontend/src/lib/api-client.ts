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

type AuthSyncMessage =
  | { type: "REFRESHED"; data: TokenResponse; at: number }
  | { type: "LOGOUT" };

let refreshPromise: Promise<TokenResponse | null> | null = null;
let lastBroadcastRefresh: { data: TokenResponse; at: number } | null = null;
let authChannel: BroadcastChannel | null = null;

function getAuthChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }
  if (!authChannel) {
    authChannel = new BroadcastChannel("devdesk-auth-sync");
    authChannel.onmessage = (event: MessageEvent<AuthSyncMessage>) => {
      const msg = event.data;
      if (msg?.type === "REFRESHED") {
        lastBroadcastRefresh = { data: msg.data, at: msg.at };
        useAuthStore.getState().setSession(msg.data.access_token, msg.data.user);
      } else if (msg?.type === "LOGOUT") {
        lastBroadcastRefresh = null;
        useAuthStore.getState().clearSession();
      }
    };
  }
  return authChannel;
}

function broadcastAuthEvent(message: AuthSyncMessage): void {
  try {
    getAuthChannel()?.postMessage(message);
  } catch {
    // Ignore channel errors in restricted contexts
  }
}

// Initialize listener once on module load in browser tabs
if (typeof window !== "undefined") {
  getAuthChannel();
}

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

async function performSingleRefresh(): Promise<TokenResponse | null> {
  // Reuse a token freshly broadcast by a sibling tab while waiting on the lock.
  if (lastBroadcastRefresh && Date.now() - lastBroadcastRefresh.at < 5_000) {
    const recent = lastBroadcastRefresh.data;
    useAuthStore.getState().setSession(recent.access_token, recent.user);
    return recent;
  }

  try {
    const response = await fetch(`${env.apiUrl}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
    });
    if (!response.ok) {
      lastBroadcastRefresh = null;
      useAuthStore.getState().clearSession();
      broadcastAuthEvent({ type: "LOGOUT" });
      return null;
    }
    const data = (await response.json()) as TokenResponse;
    lastBroadcastRefresh = { data, at: Date.now() };
    useAuthStore.getState().setSession(data.access_token, data.user);
    broadcastAuthEvent({ type: "REFRESHED", data, at: Date.now() });
    return data;
  } catch {
    useAuthStore.getState().setSessionChecked(true);
    return null;
  }
}

export async function refreshSessionToken(): Promise<TokenResponse | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        if (typeof navigator !== "undefined" && navigator.locks?.request) {
          return await navigator.locks.request(
            "devdesk-auth-refresh",
            performSingleRefresh,
          );
        }
        return await performSingleRefresh();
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

interface UploadFormDataOptions {
  token?: string | null;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
  skipAuthRefresh?: boolean;
}

function sendFormDataXhr<T>(
  path: string,
  formData: FormData,
  bearerToken?: string | null,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal,
): Promise<{ status: number; data: T | null; errorMessage: string | null }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${env.apiUrl}${path}`, true);

    if (bearerToken) {
      xhr.setRequestHeader("Authorization", `Bearer ${bearerToken}`);
    }

    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (event: ProgressEvent<EventTarget>) => {
        if (event.lengthComputable && event.total > 0) {
          const pct = Math.min(
            100,
            Math.max(0, Math.round((event.loaded / event.total) * 100)),
          );
          onProgress(pct);
        }
      };
    }

    const abortHandler = () => {
      xhr.abort();
      reject(new ApiRequestError("Upload cancelled", 499));
    };

    if (signal) {
      if (signal.aborted) {
        abortHandler();
        return;
      }
      signal.addEventListener("abort", abortHandler, { once: true });
    }

    xhr.onload = () => {
      if (signal) {
        signal.removeEventListener("abort", abortHandler);
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        if (onProgress) onProgress(100);
        try {
          const parsed = xhr.responseText
            ? (JSON.parse(xhr.responseText) as T)
            : null;
          resolve({ status: xhr.status, data: parsed, errorMessage: null });
        } catch {
          resolve({ status: xhr.status, data: null, errorMessage: null });
        }
        return;
      }

      let errorMessage = `Request failed (${xhr.status})`;
      try {
        const parsedError = JSON.parse(xhr.responseText) as { detail?: string };
        if (typeof parsedError.detail === "string") {
          errorMessage = parsedError.detail;
        }
      } catch {
        // Ignore JSON parse error on non-JSON failure payloads
      }
      resolve({ status: xhr.status, data: null, errorMessage });
    };

    xhr.onerror = () => {
      if (signal) {
        signal.removeEventListener("abort", abortHandler);
      }
      reject(new ApiRequestError("Network error while uploading file", 0));
    };

    xhr.send(formData);
  });
}

export async function uploadFormDataWithProgress<T>(
  path: string,
  formData: FormData,
  options: UploadFormDataOptions = {},
): Promise<T> {
  const { token, onProgress, signal, skipAuthRefresh = false } = options;

  let result = await sendFormDataXhr<T>(
    path,
    formData,
    token,
    onProgress,
    signal,
  );

  if (result.status === 401 && token && !skipAuthRefresh) {
    const refreshed = await refreshSessionToken();
    if (refreshed) {
      result = await sendFormDataXhr<T>(
        path,
        formData,
        refreshed.access_token,
        onProgress,
        signal,
      );
    }
  }

  if (result.status < 200 || result.status >= 300 || result.data === null) {
    throw new ApiRequestError(
      result.errorMessage ?? `Request failed (${result.status})`,
      result.status,
    );
  }

  return result.data;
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

  logout: async (token: string | null) => {
    try {
      await apiFetch<void>("/auth/logout", {
        method: "POST",
        token,
        credentials: "include",
        skipAuthRefresh: true,
      });
    } finally {
      lastBroadcastRefresh = null;
      broadcastAuthEvent({ type: "LOGOUT" });
    }
  },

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
