import { apiFetch } from "@/lib/api-client";
import type {
  Comment,
  CommentListResponse,
  CommentPayload,
} from "@/types/api";

export const commentsApi = {
  list: (
    token: string,
    orgId: string,
    issueId: string,
    params?: { limit?: number; offset?: number },
  ) => {
    const search = new URLSearchParams();
    if (params?.limit !== undefined) search.set("limit", String(params.limit));
    if (params?.offset !== undefined) {
      search.set("offset", String(params.offset));
    }
    const qs = search.toString();
    return apiFetch<CommentListResponse>(
      `/orgs/${orgId}/issues/${issueId}/comments${qs ? `?${qs}` : ""}`,
      { token },
    );
  },

  create: (
    token: string,
    orgId: string,
    issueId: string,
    payload: CommentPayload,
  ) =>
    apiFetch<Comment>(`/orgs/${orgId}/issues/${issueId}/comments`, {
      method: "POST",
      token,
      body: payload,
    }),

  update: (
    token: string,
    orgId: string,
    commentId: string,
    payload: CommentPayload,
  ) =>
    apiFetch<Comment>(`/orgs/${orgId}/comments/${commentId}`, {
      method: "PATCH",
      token,
      body: payload,
    }),

  remove: (token: string, orgId: string, commentId: string) =>
    apiFetch<void>(`/orgs/${orgId}/comments/${commentId}`, {
      method: "DELETE",
      token,
    }),
};
