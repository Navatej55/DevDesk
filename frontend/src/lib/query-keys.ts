import type { DocumentFilterParams, IssueFilterParams } from "@/types/api";

export const queryKeys = {
  auth: {
    me: (token: string | null) => ["auth", "me", token] as const,
  },
  orgs: {
    members: (orgId: string | undefined) =>
      ["orgs", orgId, "members"] as const,
    invitations: (orgId: string | undefined) =>
      ["orgs", orgId, "invitations"] as const,
  },
  projects: {
    all: (orgId: string | undefined) => ["orgs", orgId, "projects"] as const,
    detail: (orgId: string | undefined, projectId: string) =>
      ["orgs", orgId, "projects", projectId] as const,
  },
  issues: {
    root: (orgId: string | undefined) => ["orgs", orgId, "issues"] as const,
    listRoot: (orgId: string | undefined) =>
      ["orgs", orgId, "issues", "list"] as const,
    list: (orgId: string | undefined, filters?: IssueFilterParams) =>
      ["orgs", orgId, "issues", "list", filters ?? {}] as const,
    stats: (orgId: string | undefined) =>
      ["orgs", orgId, "issues", "stats"] as const,
    detail: (orgId: string | undefined, issueId: string) =>
      ["orgs", orgId, "issues", "detail", issueId] as const,
  },
  comments: {
    list: (
      orgId: string | undefined,
      issueId: string,
      params?: { limit?: number; offset?: number },
    ) => ["orgs", orgId, "issues", issueId, "comments", params ?? {}] as const,
  },
  documents: {
    root: (orgId: string | undefined) => ["orgs", orgId, "documents"] as const,
    listRoot: (orgId: string | undefined) =>
      ["orgs", orgId, "documents", "list"] as const,
    list: (orgId: string | undefined, filters?: DocumentFilterParams) =>
      ["orgs", orgId, "documents", "list", filters ?? {}] as const,
    detail: (orgId: string | undefined, documentId: string) =>
      ["orgs", orgId, "documents", "detail", documentId] as const,
  },
};
