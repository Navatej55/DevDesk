"use client";

import { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  UploadCloud,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatFileSize,
  getDocumentFormatLabel,
  useUploadDocument,
  validateDocumentFile,
} from "@/features/knowledge/hooks/use-documents";
import { MAX_DOCUMENT_SIZE_MB, type DocumentItem } from "@/features/knowledge/types/document";
import { ApiRequestError } from "@/lib/api-client";
import type { Project } from "@/types/api";

interface DocumentUploadCardProps {
  orgId?: string;
  projects: Project[];
  documents?: DocumentItem[];
  onUploaded?: () => void;
}

export function DocumentUploadCard({
  orgId,
  projects,
  documents,
  onUploaded,
}: DocumentUploadCardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState<string>("");
  const [isDragging, setIsDragging] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [lastUploaded, setLastUploaded] = useState<{
    id: string;
    title: string;
    initialStatus: DocumentItem["status"];
  } | null>(null);

  const uploadMutation = useUploadDocument(orgId);

  const liveUploadedStatus = lastUploaded
    ? (documents?.find((d) => d.id === lastUploaded.id)?.status ??
      lastUploaded.initialStatus)
    : null;

  const handleFileSelection = (file: File | undefined) => {
    setLastUploaded(null);
    if (!file) return;
    const error = validateDocumentFile(file);
    if (error) {
      setValidationError(error);
      setSelectedFile(null);
      return;
    }
    setValidationError(null);
    setSelectedFile(file);
    if (!title.trim()) {
      const baseName = file.name.replace(/\.(pdf|txt|md)$/i, "");
      setTitle(baseName);
    }
  };

  const resetForm = () => {
    setSelectedFile(null);
    setTitle("");
    setProjectId("");
    setValidationError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || uploadMutation.isPending) return;

    const fileError = validateDocumentFile(selectedFile);
    if (fileError) {
      setValidationError(fileError);
      return;
    }

    setValidationError(null);
    setLastUploaded(null);

    try {
      const created = await uploadMutation.mutateAsync({
        file: selectedFile,
        title: title.trim() || undefined,
        project_id: projectId || null,
      });
      setLastUploaded({
        id: created.id,
        title: created.title,
        initialStatus: created.status,
      });
      resetForm();
      onUploaded?.();
    } catch (err) {
      const message =
        err instanceof ApiRequestError
          ? err.message
          : "Document upload failed. Please try again.";
      setValidationError(message);
    }
  };

  return (
    <Card>
      <CardContent className="p-4 sm:p-5">
        <form onSubmit={handleUpload} className="space-y-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold">Upload documentation</h2>
              <p className="text-xs text-muted-foreground">
                Add technical specs, architecture notes, or runbooks (.pdf, .txt, .md up to{" "}
                {MAX_DOCUMENT_SIZE_MB} MB) for RAG indexing.
              </p>
            </div>
            {selectedFile && !uploadMutation.isPending ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetForm}
                className="h-7 self-start px-2 text-xs text-muted-foreground sm:self-auto"
              >
                <X className="mr-1 h-3.5 w-3.5" />
                Clear selection
              </Button>
            ) : null}
          </div>

          <div
            role="button"
            tabIndex={0}
            aria-label="Document file dropzone. Press Enter or Space to choose a file, or drag and drop a PDF, TXT, or Markdown file."
            onClick={() => {
              if (!uploadMutation.isPending) {
                fileInputRef.current?.click();
              }
            }}
            onKeyDown={(e) => {
              if (
                (e.key === "Enter" || e.key === " ") &&
                !uploadMutation.isPending
              ) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!uploadMutation.isPending) setIsDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setIsDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (uploadMutation.isPending) return;
              handleFileSelection(e.dataTransfer.files?.[0]);
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              isDragging
                ? "border-primary bg-primary/5"
                : "border-border/80 bg-muted/20 hover:border-foreground/30 hover:bg-muted/35"
            } ${uploadMutation.isPending ? "pointer-events-none opacity-65" : ""}`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
              aria-label="Select document file"
              className="sr-only"
              onChange={(e) => handleFileSelection(e.target.files?.[0])}
            />

            {selectedFile ? (
              <div className="flex w-full max-w-lg items-center justify-between gap-3 rounded-md border bg-card px-3 py-2.5 text-left">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {getDocumentFormatLabel(
                        selectedFile.type,
                        selectedFile.name,
                      )}{" "}
                      · {formatFileSize(selectedFile.size)}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-xs font-medium text-muted-foreground">
                  Change
                </span>
              </div>
            ) : (
              <div className="space-y-1.5">
                <UploadCloud className="mx-auto h-6 w-6 text-muted-foreground" />
                <p className="text-sm font-medium">
                  Drop a file here, or{" "}
                  <span className="underline underline-offset-4">
                    browse from computer
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  Supports PDF, TXT, and Markdown · Max {MAX_DOCUMENT_SIZE_MB} MB
                </p>
              </div>
            )}
          </div>

          {selectedFile ? (
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="space-y-1.5 sm:col-span-5">
                <Label htmlFor="doc-upload-title" className="text-xs">
                  Document title (optional)
                </Label>
                <Input
                  id="doc-upload-title"
                  placeholder="Defaults to filename"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  disabled={uploadMutation.isPending}
                  maxLength={500}
                  className="h-8 text-sm"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-4">
                <Label htmlFor="doc-upload-project" className="text-xs">
                  Scope / Project
                </Label>
                <select
                  id="doc-upload-project"
                  aria-label="Document project scope"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  disabled={uploadMutation.isPending}
                  className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <option value="">Entire workspace (org-wide)</option>
                  {projects.map((proj) => (
                    <option key={proj.id} value={proj.id}>
                      {proj.key} — {proj.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end sm:col-span-3">
                <Button
                  type="submit"
                  size="sm"
                  disabled={uploadMutation.isPending || !selectedFile}
                  className="h-8 w-full"
                >
                  {uploadMutation.isPending ? (
                    <>
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      Uploading ({uploadMutation.uploadProgress}%)
                    </>
                  ) : (
                    <>
                      <UploadCloud className="mr-1.5 h-3.5 w-3.5" />
                      Upload document
                    </>
                  )}
                </Button>
              </div>
            </div>
          ) : null}

          {uploadMutation.isPending ? (
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={uploadMutation.uploadProgress}
              aria-label="Upload progress"
              className="space-y-1"
            >
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-primary transition-all duration-150"
                  style={{ width: `${uploadMutation.uploadProgress}%` }}
                />
              </div>
              <p className="text-right text-[11px] text-muted-foreground">
                Uploading to private S3 storage… {uploadMutation.uploadProgress}%
              </p>
            </div>
          ) : null}

          {validationError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{validationError}</span>
            </div>
          ) : null}

          {lastUploaded && liveUploadedStatus ? (
            <div
              role="status"
              className="flex items-start justify-between gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300"
            >
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  {liveUploadedStatus === "indexed"
                    ? `"${lastUploaded.title}" is now indexed and ready for AI queries.`
                    : liveUploadedStatus === "failed"
                      ? `"${lastUploaded.title}" finished with an indexing error. See details below.`
                      : `"${lastUploaded.title}" uploaded (${liveUploadedStatus}). Background indexing is in progress.`}
                </span>
              </div>
              <button
                type="button"
                aria-label="Dismiss upload notice"
                onClick={() => setLastUploaded(null)}
                className="shrink-0 rounded p-0.5 hover:bg-emerald-500/20"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}
