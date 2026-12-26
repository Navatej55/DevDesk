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

import { formatShortDate } from "@/components/issues/issue-constants";
import { getMonogram } from "@/components/layout/navigation-config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTableShell, PaginationBar } from "@/components/ui/data-table-shell";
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
  return (
    <DataTableShell
      footer={
        <PaginationBar
          total={total}
          limit={limit}
          offset={offset}
          itemLabel={total === 1 ? "document" : "documents"}
          onPageChange={onPageChange}
        />
      }
    >
      <div className="relative">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-border bg-surface-sunken/55 text-xs font-medium text-muted-foreground">
              <th className="px-4 py-2.5 font-medium">Document</th>
              <th className="px-4 py-2.5 font-medium">Format</th>
              <th className="px-4 py-2.5 font-medium">Scope</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 text-right font-medium">Chunks</th>
              <th className="hidden px-4 py-2.5 font-medium lg:table-cell">
                Uploaded
              </th>
              <th className="px-4 py-2.5 text-right font-medium">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-border">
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
                doc.uploader?.full_name ??
                doc.uploader?.email ??
                "Workspace member";

              return (
                <tr
                  key={doc.id}
                  className="group transition-colors hover:bg-accent/40"
                >
                  <td className="max-w-sm px-4 py-3">
                    <div className="flex items-start gap-2.5">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-surface-sunken text-muted-foreground">
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <button
                          type="button"
                          onClick={() => onInspect(doc)}
                          className="block max-w-full truncate text-left font-medium text-foreground hover:text-brand hover:underline focus-visible:ring-2 focus-visible:ring-ring/45 focus-visible:outline-none"
                        >
                          {doc.title}
                        </button>
                        <p className="text-[11px] text-muted-foreground tabular-nums">
                          {formatFileSize(doc.file_size_bytes)} · v
                          {doc.processing_version}
                        </p>
                        {doc.status === "failed" && doc.error_message ? (
                          <div className="flex items-start gap-1.5 rounded-md border border-priority-urgent-border bg-priority-urgent-soft px-2 py-1 text-[11px] text-priority-urgent">
                            <AlertCircle
                              className="mt-0.5 h-3 w-3 shrink-0"
                              aria-hidden="true"
                            />
                            <span className="line-clamp-2">
                              {doc.error_message}
                            </span>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-3">
                    <Badge
                      variant="outline"
                      className="rounded-md px-1.5 font-mono text-[10px] font-medium"
                    >
                      {formatLabel}
                    </Badge>
                  </td>

                  <td className="px-4 py-3">
                    {doc.project ? (
                      <Badge
                        variant="secondary"
                        className="max-w-[120px] truncate rounded-md px-1.5 font-mono text-[10px]"
                      >
                        {doc.project.key}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Org-wide
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <DocumentStatusBadge status={doc.status} />
                      {doc.status === "failed" && manageable ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => onReindex(doc)}
                          disabled={isReindexing}
                          className="h-6 px-2 text-[11px]"
                        >
                          {isReindexing ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            "Retry"
                          )}
                        </Button>
                      ) : null}
                    </div>
                  </td>

                  <td className="px-4 py-3 text-right font-mono text-xs text-foreground tabular-nums">
                    {doc.status === "indexed" ? doc.chunk_count : "—"}
                  </td>

                  <td className="hidden px-4 py-3 lg:table-cell">
                    <div className="flex items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border bg-secondary font-mono text-[9px] font-semibold text-secondary-foreground">
                        {getMonogram(uploaderName, "?")}
                      </span>
                      <div className="min-w-0 leading-tight">
                        <p className="truncate text-xs font-medium text-foreground">
                          {uploaderName}
                        </p>
                        <p className="text-[11px] text-muted-foreground tabular-nums">
                          {formatShortDate(doc.created_at)}
                        </p>
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Download ${doc.title}`}
                        title="Download original file"
                        disabled={isDownloading}
                        onClick={() => onDownload(doc)}
                        className="text-muted-foreground hover:text-foreground"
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
                              size="icon-sm"
                              aria-label={`More actions for ${doc.title}`}
                              className="text-muted-foreground hover:text-foreground"
                            />
                          }
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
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
                              {manageable
                                ? "Reindex"
                                : "Reindex (owner/uploader)"}
                            </span>
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            disabled={!manageable}
                            onClick={() => onDeleteRequest(doc)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>
                              {manageable
                                ? "Delete"
                                : "Delete (owner/uploader)"}
                            </span>
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-card to-transparent lg:hidden"
        />
      </div>
    </DataTableShell>
  );
}
