export type {
  DocumentDownloadUrlResponse,
  DocumentFilterParams,
  DocumentItem,
  DocumentListResponse,
  DocumentSortField,
  DocumentStatus,
  SortOrder,
} from "@/types/api";

export const ALLOWED_DOCUMENT_EXTENSIONS = [".pdf", ".txt", ".md"] as const;
export const MAX_DOCUMENT_SIZE_MB = 20;
export const MAX_DOCUMENT_SIZE_BYTES = MAX_DOCUMENT_SIZE_MB * 1024 * 1024;
