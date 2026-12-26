"use client";

import { AlertCircle, Download, Loader2, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DocumentStatusBadge } from "@/features/knowledge/components/document-status-badge";
import {
  formatFileSize,
  getDocumentFormatLabel,
  useDocumentDetail,
} from "@/features/knowledge/hooks/use-documents";
import type { DocumentItem } from "@/features/knowledge/types/document";

interface DocumentMetadataDialogProps {
  orgId?: string;
  document: DocumentItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDownload: (doc: DocumentItem) => void;
  onReindex: (doc: DocumentItem) => void;
  isDownloading?: boolean;
  isReindexing?: boolean;
  canManage?: boolean;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString();
}

export function DocumentMetadataDialog({
  orgId,
  document,
  open,
  onOpenChange,
  onDownload,
  onReindex,
  isDownloading = false,
  isReindexing = false,
  canManage = false,
}: DocumentMetadataDialogProps) {
  const detailQuery = useDocumentDetail(orgId, open ? document?.id : null);
  const current = detailQuery.data ?? document;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 pr-6">
            <span className="truncate">{current?.title ?? "Document"}</span>
          </DialogTitle>
          <DialogDescription>
            Ingestion metadata, AWS S3 storage reference, and embedding configuration.
          </DialogDescription>
        </DialogHeader>

        {current ? (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <DocumentStatusBadge status={current.status} />
              <Badge variant="outline" className="font-mono text-xs">
                {getDocumentFormatLabel(current.mime_type, current.file_key)}
              </Badge>
              <Badge variant="secondary" className="text-xs">
                {current.project
                  ? `${current.project.key} — ${current.project.name}`
                  : "Entire organization"}
              </Badge>
            </div>

            {current.error_message ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-md border border-priority-urgent-border bg-priority-urgent-soft p-3 text-xs text-priority-urgent"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{current.error_message}</span>
              </div>
            ) : null}

            <dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 rounded-md border border-border bg-surface-sunken/50 p-3.5 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">File size</dt>
                <dd className="font-medium">
                  {formatFileSize(current.file_size_bytes)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">MIME type</dt>
                <dd className="font-mono">{current.mime_type}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Chunk count</dt>
                <dd className="font-mono font-medium">{current.chunk_count}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Processing version</dt>
                <dd className="font-mono">v{current.processing_version}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Embedding model</dt>
                <dd className="font-mono">
                  {current.embedding_model} ({current.embedding_dimension}d)
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Uploaded by</dt>
                <dd className="truncate font-medium">
                  {current.uploader?.full_name ??
                    current.uploader?.email ??
                    "Workspace member"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Uploaded at</dt>
                <dd>{formatDateTime(current.created_at)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Indexed at</dt>
                <dd>{formatDateTime(current.indexed_at)}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-muted-foreground">Document ID</dt>
                <dd className="break-words font-mono text-[11px]">{current.id}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-muted-foreground">Private S3 object key</dt>
                <dd className="break-words font-mono text-[11px]">
                  {current.file_key}
                </dd>
              </div>
            </dl>
          </div>
        ) : null}

        <DialogFooter className="gap-2 sm:gap-2">
          {current ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isDownloading}
                onClick={() => onDownload(current)}
              >
                {isDownloading ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                )}
                Download
              </Button>
              {canManage ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isReindexing}
                  onClick={() => onReindex(current)}
                >
                  {isReindexing ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Reindex
                </Button>
              ) : null}
            </>
          ) : null}
          <Button
            type="button"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
