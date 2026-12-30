"use client";

import { useId, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  UploadCloud,
  X,
} from "lucide-react";

import { AppSelect, type AppSelectOption } from "@/components/ui/app-select";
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
import {
  MAX_DOCUMENT_SIZE_MB,
  type DocumentItem,
} from "@/features/knowledge/types/document";
import { ApiRequestError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { Project } from "@/types/api";

interface DocumentUploadCardProps {
  orgId?: string;
  projects: Project[];
  documents?: DocumentItem[];
  onUploaded?: (doc: DocumentItem) => void;
  variant?: "card" | "embedded";
  onCancel?: () => void;
}

export function DocumentUploadCard({
  orgId,
  projects,
  documents,
  onUploaded,
  variant = "card",
  onCancel,
}: DocumentUploadCardProps) {
  const uid = useId();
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

  const projectOptions = useMemo<AppSelectOption[]>(
    () => [
      { value: "", label: "Entire workspace (org-wide)" },
      ...projects.map((proj) => ({
        value: proj.id,
        label: `${proj.key} — ${proj.name}`,
      })),
    ],
    [projects],
  );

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
      onUploaded?.(created);
    } catch (err) {
      const message =
        err instanceof ApiRequestError
          ? err.message
          : "Document upload failed. Please try again.";
      setValidationError(message);
    }
  };

  const formContent = (
    <form onSubmit={handleUpload} className="space-y-4">
      {variant === "card" ? (
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold">Upload documentation</h2>
            <p className="text-xs text-muted-foreground">
              Add technical specs, architecture notes, or runbooks (.pdf, .txt,
              .md up to {MAX_DOCUMENT_SIZE_MB} MB) for RAG indexing.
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
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Clear selection
            </Button>
          ) : null}
        </div>
      ) : null}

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
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 text-center transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          variant === "embedded" ? "py-7" : "py-5",
          isDragging
            ? "border-brand bg-brand-soft"
            : "border-border bg-surface-sunken/50 hover:border-foreground/25 hover:bg-accent/40",
          uploadMutation.isPending && "pointer-events-none opacity-65",
        )}
      >
        <input
          id={`${uid}-file`}
          name="document-file"
          ref={fileInputRef}
          type="file"
          accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
          aria-label="Select document file"
          className="sr-only"
          onChange={(e) => handleFileSelection(e.target.files?.[0])}
        />

        {selectedFile ? (
          <div className="flex w-full max-w-lg items-center justify-between gap-3 rounded-md border border-border bg-card px-3 py-2.5 text-left">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-surface-sunken text-muted-foreground">
                <FileText className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-medium text-foreground">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {getDocumentFormatLabel(selectedFile.type, selectedFile.name)}{" "}
                  · {formatFileSize(selectedFile.size)}
                </p>
              </div>
            </div>
            <span className="shrink-0 text-xs font-medium text-brand">
              Change
            </span>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-md border border-border bg-card text-muted-foreground">
              <UploadCloud className="h-4 w-4" aria-hidden="true" />
            </div>
            <p className="text-[13px] font-medium text-foreground">
              Drop a file here, or{" "}
              <span className="text-brand underline underline-offset-4">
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
        <div
          className={cn(
            "grid gap-3",
            variant === "embedded" ? "sm:grid-cols-2" : "sm:grid-cols-12",
          )}
        >
          <div
            className={cn(
              "space-y-1.5",
              variant === "card" && "sm:col-span-5",
            )}
          >
            <Label htmlFor={`${uid}-title`} className="text-xs">
              Document title (optional)
            </Label>
            <Input
              id={`${uid}-title`}
              placeholder="Defaults to filename"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={uploadMutation.isPending}
              maxLength={500}
              className="h-9 text-[13px]"
            />
          </div>

          <div
            className={cn(
              "space-y-1.5",
              variant === "card" && "sm:col-span-4",
            )}
          >
            <Label htmlFor={`${uid}-project`} className="text-xs">
              Scope / Project
            </Label>
            <AppSelect
              id={`${uid}-project`}
              ariaLabel="Document project scope"
              value={projectId}
              onValueChange={setProjectId}
              options={projectOptions}
              disabled={uploadMutation.isPending}
              size="md"
              fullWidth
              modal={variant === "embedded"}
            />
          </div>

          {variant === "card" ? (
            <div className="flex items-end sm:col-span-3">
              <Button
                type="submit"
                size="sm"
                disabled={uploadMutation.isPending || !selectedFile}
                className="h-9 w-full"
              >
                {uploadMutation.isPending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Uploading ({uploadMutation.uploadProgress}%)
                  </>
                ) : (
                  <>
                    <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                    Upload document
                  </>
                )}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {uploadMutation.isPending ? (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={uploadMutation.uploadProgress}
          aria-label="Upload progress"
          className="space-y-1.5"
        >
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
            <div
              className="h-full rounded-full bg-brand transition-[width] duration-150"
              style={{ width: `${uploadMutation.uploadProgress}%` }}
            />
          </div>
          <p className="text-right text-[11px] text-muted-foreground tabular-nums">
            Uploading to private S3 storage… {uploadMutation.uploadProgress}%
          </p>
        </div>
      ) : null}

      {validationError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-priority-urgent-border bg-priority-urgent-soft px-3 py-2 text-xs text-priority-urgent"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{validationError}</span>
        </div>
      ) : null}

      {lastUploaded && liveUploadedStatus ? (
        <div
          role="status"
          className={cn(
            "flex items-start justify-between gap-2 rounded-md border px-3 py-2 text-xs",
            liveUploadedStatus === "failed"
              ? "border-priority-urgent-border bg-priority-urgent-soft text-priority-urgent"
              : "border-status-done-border bg-status-done-soft text-status-done",
          )}
        >
          <div className="flex items-start gap-2">
            {liveUploadedStatus === "failed" ? (
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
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
            className="shrink-0 rounded p-0.5 hover:bg-foreground/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {variant === "embedded" ? (
        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <div>
            {selectedFile && !uploadMutation.isPending ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetForm}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Clear selection
              </Button>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {onCancel ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploadMutation.isPending}
                onClick={onCancel}
              >
                {lastUploaded ? "Done" : "Cancel"}
              </Button>
            ) : null}
            <Button
              type="submit"
              size="sm"
              disabled={uploadMutation.isPending || !selectedFile}
            >
              {uploadMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Uploading ({uploadMutation.uploadProgress}%)
                </>
              ) : (
                <>
                  <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                  Upload document
                </>
              )}
            </Button>
          </div>
        </div>
      ) : null}
    </form>
  );

  if (variant === "embedded") {
    return formContent;
  }

  return (
    <Card>
      <CardContent className="p-4 sm:p-5">{formContent}</CardContent>
    </Card>
  );
}
