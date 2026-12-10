import { apiFetch } from "@/lib/api-client";
import type {
  Issue,
  IssueCreatePayload,
  IssueFilterParams,
  IssueListResponse,
  IssueStatsResponse,
  IssueUpdatePayload,
} from "@/types/api";

function buildIssuesQueryString(filters?: IssueFilterParams): string {
  if (!filters) return "";
  const params = new URLSearchParams();
  if (filters.project_id) params.set("project_id", filters.project_id);
  if (filters.status) params.set("status", filters.status);
  if (filters.priority) params.set("priority", filters.priority);
  if (filters.type) params.set("type", filters.type);
  if (filters.assignee_id) params.set("assignee_id", filters.assignee_id);
  if (filters.q && filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.limit !== undefined) params.set("limit", String(filters.limit));
  if (filters.offset !== undefined) params.set("offset", String(filters.offset));
  if (filters.sort_by) params.set("sort_by", filters.sort_by);
  if (filters.sort_order) params.set("sort_order", filters.sort_order);

  const query = params.toString();
  return query ? `?${query}` : "";
}

export const issuesApi = {
  list: (token: string, orgId: string, filters?: IssueFilterParams) =>
    apiFetch<IssueListResponse>(
      `/orgs/${orgId}/issues${buildIssuesQueryString(filters)}`,
      { token },
    ),

  stats: (token: string, orgId: string) =>
    apiFetch<IssueStatsResponse>(`/orgs/${orgId}/issues/stats`, { token }),

  get: (token: string, orgId: string, issueId: string) =>
    apiFetch<Issue>(`/orgs/${orgId}/issues/${issueId}`, { token }),

  create: (
    token: string,
    orgId: string,
    projectId: string,
    payload: IssueCreatePayload,
  ) =>
    apiFetch<Issue>(`/orgs/${orgId}/projects/${projectId}/issues`, {
      method: "POST",
      token,
      body: payload,
    }),

  update: (
    token: string,
    orgId: string,
    issueId: string,
    payload: IssueUpdatePayload,
  ) =>
    apiFetch<Issue>(`/orgs/${orgId}/issues/${issueId}`, {
      method: "PATCH",
      token,
      body: payload,
    }),

  remove: (token: string, orgId: string, issueId: string) =>
    apiFetch<void>(`/orgs/${orgId}/issues/${issueId}`, {
      method: "DELETE",
      token,
    }),
};
