import { apiFetch, uploadFormDataWithProgress } from "@/lib/api-client";
import type {
  DocumentDownloadUrlResponse,
  DocumentFilterParams,
  DocumentItem,
  DocumentListResponse,
} from "@/features/knowledge/types/document";

function buildDocumentsQueryString(filters?: DocumentFilterParams): string {
  if (!filters) return "";
  const params = new URLSearchParams();
  if (filters.project_id) params.set("project_id", filters.project_id);
  if (filters.status) params.set("status", filters.status);
  if (filters.q && filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.limit !== undefined) params.set("limit", String(filters.limit));
  if (filters.offset !== undefined) params.set("offset", String(filters.offset));
  if (filters.sort_by) params.set("sort_by", filters.sort_by);
  if (filters.sort_order) params.set("sort_order", filters.sort_order);

  const query = params.toString();
  return query ? `?${query}` : "";
}

export interface UploadDocumentPayload {
  file: File;
  title?: string;
  project_id?: string | null;
}

export const documentsApi = {
  list: (token: string, orgId: string, filters?: DocumentFilterParams) =>
    apiFetch<DocumentListResponse>(
      `/orgs/${orgId}/documents${buildDocumentsQueryString(filters)}`,
      { token },
    ),

  get: (token: string, orgId: string, documentId: string) =>
    apiFetch<DocumentItem>(`/orgs/${orgId}/documents/${documentId}`, {
      token,
    }),

  upload: (
    token: string,
    orgId: string,
    payload: UploadDocumentPayload,
    options?: {
      onProgress?: (percent: number) => void;
      signal?: AbortSignal;
    },
  ) => {
    const formData = new FormData();
    formData.append("file", payload.file);
    if (payload.title && payload.title.trim()) {
      formData.append("title", payload.title.trim());
    }
    if (payload.project_id) {
      formData.append("project_id", payload.project_id);
    }

    return uploadFormDataWithProgress<DocumentItem>(
      `/orgs/${orgId}/documents`,
      formData,
      {
        token,
        onProgress: options?.onProgress,
        signal: options?.signal,
      },
    );
  },

  getDownloadUrl: (token: string, orgId: string, documentId: string) =>
    apiFetch<DocumentDownloadUrlResponse>(
      `/orgs/${orgId}/documents/${documentId}/download-url`,
      { token },
    ),

  reindex: (token: string, orgId: string, documentId: string) =>
    apiFetch<DocumentItem>(`/orgs/${orgId}/documents/${documentId}/reindex`, {
      method: "POST",
      token,
    }),

  remove: (token: string, orgId: string, documentId: string) =>
    apiFetch<void>(`/orgs/${orgId}/documents/${documentId}`, {
      method: "DELETE",
      token,
    }),
};
