"use client";

import {
  AlertCircle,
  Download,
  FileText,
  Info,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  Trash2,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DocumentStatusBadge } from "@/features/knowledge/components/document-status-badge";
import {
  formatFileSize,
  getDocumentFormatLabel,
} from "@/features/knowledge/hooks/use-documents";
import type { DocumentItem } from "@/features/knowledge/types/document";

interface DocumentsTableProps {
  items: DocumentItem[];
  total: number;
  limit: number;
  offset: number;
  onPageChange: (nextOffset: number) => void;
  onInspect: (doc: DocumentItem) => void;
  onDownload: (doc: DocumentItem) => void;
  onReindex: (doc: DocumentItem) => void;
  onDeleteRequest: (doc: DocumentItem) => void;
  downloadingId?: string | null;
  reindexingId?: string | null;
  currentUserId?: string;
  currentUserRole?: string;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function canManageDocument(
  doc: DocumentItem,
  currentUserId?: string,
  currentUserRole?: string,
): boolean {
  if (currentUserRole === "owner" || currentUserRole === "admin") {
    return true;
  }
  return Boolean(
    currentUserId && doc.uploaded_by && doc.uploaded_by === currentUserId,
  );
}

export function DocumentsTable({
  items,
  total,
  limit,
  offset,
  onPageChange,
  onInspect,
  onDownload,
  onReindex,
  onDeleteRequest,
  downloadingId,
  reindexingId,
  currentUserId,
  currentUserRole,
}: DocumentsTableProps) {
  const start = total === 0 ? 0 : offset + 1;
  const end = Math.min(total, offset + items.length);
  const hasPrev = offset > 0;
  const hasNext = offset + limit < total;

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-lg border bg-card">
        {/* Desktop Header */}
        <div className="hidden grid-cols-12 items-center gap-3 border-b bg-muted/40 px-4 py-2.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground lg:grid">
          <div className="col-span-4">Document</div>
          <div className="col-span-2">Scope & Format</div>
          <div className="col-span-2">Status</div>
          <div className="col-span-1 text-right">Chunks</div>
          <div className="col-span-2">Uploaded</div>
          <div className="col-span-1 text-right">Actions</div>
        </div>

        <div className="divide-y">
          {items.map((doc) => {
            const manageable = canManageDocument(
              doc,
              currentUserId,
              currentUserRole,
            );
            const isDownloading = downloadingId === doc.id;
            const isReindexing = reindexingId === doc.id;
            const formatLabel = getDocumentFormatLabel(
              doc.mime_type,
              doc.file_key || doc.title,
            );
            const uploaderName =
              doc.uploader?.full_name ?? doc.uploader?.email ?? "Workspace member";

            return (
              <div
                key={doc.id}
                className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-muted/25 lg:grid lg:grid-cols-12 lg:items-center"
              >
                {/* Title & error detail */}
                <div className="min-w-0 space-y-1 lg:col-span-4">
                  <div className="flex items-start gap-2.5">
                    <FileText
                      className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onInspect(doc)}
                        className="block max-w-full truncate text-left text-sm font-medium hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      >
                        {doc.title}
                      </button>
                      <p className="text-xs text-muted-foreground">
                        {formatFileSize(doc.file_size_bytes)} · v
                        {doc.processing_version}
                      </p>
                    </div>
                  </div>
                  {doc.status === "failed" && doc.error_message ? (
                    <div className="flex items-start gap-1.5 rounded bg-destructive/10 px-2 py-1 text-xs text-destructive">
                      <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                      <span className="line-clamp-2">{doc.error_message}</span>
                    </div>
                  ) : null}
                </div>

                {/* Scope & Format */}
                <div className="flex flex-wrap items-center gap-1.5 lg:col-span-2">
                  <Badge variant="outline" className="text-[11px] font-mono">
                    {formatLabel}
                  </Badge>
                  {doc.project ? (
                    <Badge variant="secondary" className="max-w-full truncate text-[11px]">
                      {doc.project.key}
                    </Badge>
                  ) : (
                    <span className="text-xs text-muted-foreground">Org-wide</span>
                  )}
                </div>

                {/* Status */}
                <div className="flex items-center gap-2 lg:col-span-2">
                  <DocumentStatusBadge status={doc.status} />
                  {doc.status === "failed" && manageable ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onReindex(doc)}
                      disabled={isReindexing}
                      className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
                    >
                      {isReindexing ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        "Retry"
                      )}
                    </Button>
                  ) : null}
                </div>

                {/* Chunks */}
                <div className="flex items-center justify-between text-xs lg:col-span-1 lg:justify-end">
                  <span className="text-muted-foreground lg:hidden">Chunks</span>
                  <span className="font-mono font-medium">
                    {doc.status === "indexed" ? doc.chunk_count : "—"}
                  </span>
                </div>

                {/* Uploader & Date */}
                <div className="min-w-0 text-xs text-muted-foreground lg:col-span-2">
                  <p className="truncate font-medium text-foreground/90">
                    {uploaderName}
                  </p>
                  <p>{formatDate(doc.created_at)}</p>
                </div>

                {/* Actions */}
                <div className="flex items-center justify-end gap-1 lg:col-span-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Download ${doc.title}`}
                    title="Download original file"
                    disabled={isDownloading}
                    onClick={() => onDownload(doc)}
                    className="h-7 w-7"
                  >
                    {isDownloading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                  </Button>

                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`More actions for ${doc.title}`}
                          className="h-7 w-7"
                        />
                      }
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      <DropdownMenuItem onClick={() => onInspect(doc)}>
                        <Info className="h-3.5 w-3.5" />
                        <span>View metadata</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={isDownloading}
                        onClick={() => onDownload(doc)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download file</span>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        disabled={!manageable || isReindexing}
                        onClick={() => onReindex(doc)}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>
                          {manageable ? "Reindex" : "Reindex (owner/uploader)"}
                        </span>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        disabled={!manageable}
                        onClick={() => onDeleteRequest(doc)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>
                          {manageable ? "Delete" : "Delete (owner/uploader)"}
                        </span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Pagination Footer */}
      {total > 0 ? (
        <div className="flex flex-col gap-2 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            Showing <span className="font-medium text-foreground">{start}</span>–
            <span className="font-medium text-foreground">{end}</span> of{" "}
            <span className="font-medium text-foreground">{total}</span>{" "}
            {total === 1 ? "document" : "documents"}
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!hasPrev}
              onClick={() => onPageChange(Math.max(0, offset - limit))}
              className="h-7 px-2.5 text-xs"
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!hasNext}
              onClick={() => onPageChange(offset + limit)}
              className="h-7 px-2.5 text-xs"
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
