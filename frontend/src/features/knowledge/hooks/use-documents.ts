"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  documentsApi,
  type UploadDocumentPayload,
} from "@/features/knowledge/api/documents";
import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  MAX_DOCUMENT_SIZE_BYTES,
  MAX_DOCUMENT_SIZE_MB,
  type DocumentFilterParams,
  type DocumentItem,
} from "@/features/knowledge/types/document";
import { ApiRequestError } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";

export const IN_FLIGHT_POLL_INTERVAL_MS = 4000;

export function hasInFlightDocuments(items?: DocumentItem[]): boolean {
  if (!items || items.length === 0) return false;
  return items.some(
    (doc) => doc.status === "pending" || doc.status === "processing",
  );
}

export function validateDocumentFile(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  const hasSupportedExt = ALLOWED_DOCUMENT_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext),
  );
  if (!hasSupportedExt) {
    return "Unsupported file type. Upload a PDF (.pdf), plain text (.txt), or Markdown (.md) file.";
  }
  if (file.size === 0) {
    return "Selected file is empty (0 bytes).";
  }
  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    return `File exceeds the maximum upload size of ${MAX_DOCUMENT_SIZE_MB} MB.`;
  }
  return null;
}

export function formatFileSize(bytes: number | null): string {
  if (bytes === null || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function getDocumentFormatLabel(
  mimeType: string,
  titleOrKey: string,
): string {
  const lower = titleOrKey.toLowerCase();
  if (mimeType === "application/pdf" || lower.endsWith(".pdf")) return "PDF";
  if (mimeType === "text/markdown" || lower.endsWith(".md")) return "MD";
  if (mimeType === "text/plain" || lower.endsWith(".txt")) return "TXT";
  return mimeType.split("/")[1]?.toUpperCase() ?? "FILE";
}

export function useDocuments(orgId?: string, filters?: DocumentFilterParams) {
  const token = useAuthStore((s) => s.token);

  return useQuery({
    queryKey: queryKeys.documents.list(orgId, filters),
    queryFn: () => documentsApi.list(token!, orgId!, filters),
    enabled: Boolean(token && orgId),
    refetchInterval: (query) =>
      hasInFlightDocuments(query.state.data?.items)
        ? IN_FLIGHT_POLL_INTERVAL_MS
        : false,
    refetchIntervalInBackground: false,
  });
}

export function useDocumentDetail(orgId?: string, documentId?: string | null) {
  const token = useAuthStore((s) => s.token);

  return useQuery({
    queryKey: queryKeys.documents.detail(orgId, documentId ?? ""),
    queryFn: () => documentsApi.get(token!, orgId!, documentId!),
    enabled: Boolean(token && orgId && documentId),
    refetchInterval: (query) => {
      const doc = query.state.data;
      if (!doc) return false;
      return doc.status === "pending" || doc.status === "processing"
        ? IN_FLIGHT_POLL_INTERVAL_MS
        : false;
    },
    refetchIntervalInBackground: false,
  });
}

export function useUploadDocument(orgId?: string) {
  const token = useAuthStore((s) => s.token);
  const queryClient = useQueryClient();
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  const mutation = useMutation({
    mutationFn: async (payload: UploadDocumentPayload) => {
      if (!token || !orgId) {
        throw new ApiRequestError("Workspace session is unavailable.", 401);
      }
      setUploadProgress(0);
      return documentsApi.upload(token, orgId, payload, {
        onProgress: (pct) => setUploadProgress(pct),
      });
    },
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.documents.listRoot(orgId),
      });
      toast.success(`"${created.title}" uploaded — indexing queued`);
    },
    onSettled: () => {
      setUploadProgress(0);
    },
  });

  return {
    ...mutation,
    uploadProgress,
  };
}

export function useReindexDocument(orgId?: string) {
  const token = useAuthStore((s) => s.token);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (documentId: string) => {
      if (!token || !orgId) {
        throw new ApiRequestError("Workspace session is unavailable.", 401);
      }
      return documentsApi.reindex(token, orgId, documentId);
    },
    onSuccess: async (updated) => {
      queryClient.setQueryData(
        queryKeys.documents.detail(orgId, updated.id),
        updated,
      );
      await queryClient.invalidateQueries({
        queryKey: queryKeys.documents.listRoot(orgId),
      });
      toast.success(`Reindexing queued for "${updated.title}"`);
    },
    onError: (err) => {
      const message =
        err instanceof ApiRequestError
          ? err.message
          : "Failed to queue document reindexing.";
      toast.error(message);
    },
  });
}

export function useDeleteDocument(orgId?: string) {
  const token = useAuthStore((s) => s.token);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (documentId: string) => {
      if (!token || !orgId) {
        throw new ApiRequestError("Workspace session is unavailable.", 401);
      }
      return documentsApi.remove(token, orgId, documentId);
    },
    onSuccess: async (_, deletedId) => {
      queryClient.removeQueries({
        queryKey: queryKeys.documents.detail(orgId, deletedId),
      });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.documents.listRoot(orgId),
      });
      toast.success("Document deleted");
    },
    onError: (err) => {
      const message =
        err instanceof ApiRequestError
          ? err.message
          : "Failed to delete document.";
      toast.error(message);
    },
  });
}

export function useDownloadDocument(orgId?: string) {
  const token = useAuthStore((s) => s.token);

  return useMutation({
    mutationFn: (documentId: string) => {
      if (!token || !orgId) {
        throw new ApiRequestError("Workspace session is unavailable.", 401);
      }
      return documentsApi.getDownloadUrl(token, orgId, documentId);
    },
    onSuccess: ({ url, filename }) => {
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    },
    onError: (err) => {
      const message =
        err instanceof ApiRequestError
          ? err.message
          : "Could not generate download URL.";
      toast.error(message);
    },
  });
}
