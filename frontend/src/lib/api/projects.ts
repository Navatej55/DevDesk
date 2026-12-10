import { apiFetch } from "@/lib/api-client";
import type {
  Project,
  ProjectCreatePayload,
  ProjectUpdatePayload,
} from "@/types/api";

export const projectsApi = {
  list: (token: string, orgId: string) =>
    apiFetch<Project[]>(`/orgs/${orgId}/projects`, { token }),

  get: (token: string, orgId: string, projectId: string) =>
    apiFetch<Project>(`/orgs/${orgId}/projects/${projectId}`, { token }),

  create: (token: string, orgId: string, payload: ProjectCreatePayload) =>
    apiFetch<Project>(`/orgs/${orgId}/projects`, {
      method: "POST",
      token,
      body: payload,
    }),

  update: (
    token: string,
    orgId: string,
    projectId: string,
    payload: ProjectUpdatePayload,
  ) =>
    apiFetch<Project>(`/orgs/${orgId}/projects/${projectId}`, {
      method: "PATCH",
      token,
      body: payload,
    }),

  remove: (token: string, orgId: string, projectId: string) =>
    apiFetch<void>(`/orgs/${orgId}/projects/${projectId}`, {
      method: "DELETE",
      token,
    }),
};
