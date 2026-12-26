"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DocumentUploadCard } from "@/features/knowledge/components/document-upload-card";
import {
  MAX_DOCUMENT_SIZE_MB,
  type DocumentItem,
} from "@/features/knowledge/types/document";
import type { Project } from "@/types/api";

interface DocumentUploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  projects: Project[];
  documents?: DocumentItem[];
}

export function DocumentUploadDialog({
  open,
  onOpenChange,
  orgId,
  projects,
  documents,
}: DocumentUploadDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Upload Document</DialogTitle>
          <DialogDescription>
            Upload a PDF, TXT, or Markdown file (up to {MAX_DOCUMENT_SIZE_MB}{" "}
            MB) to private S3 storage for background chunking and RAG indexing.
          </DialogDescription>
        </DialogHeader>

        <DocumentUploadCard
          orgId={orgId}
          projects={projects}
          documents={documents}
          variant="embedded"
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
