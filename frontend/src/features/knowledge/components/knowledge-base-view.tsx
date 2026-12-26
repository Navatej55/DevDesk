"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Bot, RefreshCw, UploadCloud } from "lucide-react";

import { EmptyWorkspaceGate } from "@/components/dashboard/empty-workspace-gate";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { KnowledgeBaseSkeleton } from "@/components/layout/route-loading-skeleton";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorBanner } from "@/components/ui/state-blocks";
import { documentsApi } from "@/features/knowledge/api/documents";
import { DeleteDocumentDialog } from "@/features/knowledge/components/delete-document-dialog";
import { DocumentFiltersBar } from "@/features/knowledge/components/document-filters-bar";
import { DocumentMetadataDialog } from "@/features/knowledge/components/document-metadata-dialog";
import { DocumentUploadDialog } from "@/features/knowledge/components/document-upload-dialog";
import { DocumentsTable } from "@/features/knowledge/components/documents-table";
import {
  hasInFlightDocuments,
  useDeleteDocument,
  useDocuments,
  useDownloadDocument,
  useReindexDocument,
} from "@/features/knowledge/hooks/use-documents";
import type {
  DocumentFilterParams,
  DocumentItem,
} from "@/features/knowledge/types/document";
import { projectsApi } from "@/lib/api/projects";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";

interface WorkspaceKnowledgeContentProps {
  orgId: string;
  orgName: string;
  userId?: string;
  userRole?: string;
  token: string;
}

const SNAPSHOT_PARAMS: DocumentFilterParams = {
  limit: 100,
  offset: 0,
  sort_by: "created_at",
  sort_order: "desc",
};

function WorkspaceKnowledgeContent({
  orgId,
  orgName,
  userId,
  userRole,
  token,
}: WorkspaceKnowledgeContentProps) {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") || undefined;

  const [filters, setFilters] = useState<DocumentFilterParams>(() => ({
    q: initialQuery,
    limit: 20,
    offset: 0,
    sort_by: "created_at",
    sort_order: "desc",
  }));
  const [uploadOpen, setUploadOpen] = useState(false);
  const [inspectingDoc, setInspectingDoc] = useState<DocumentItem | null>(null);
  const [deletingDoc, setDeletingDoc] = useState<DocumentItem | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [reindexingId, setReindexingId] = useState<string | null>(null);

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects.all(orgId),
    queryFn: () => projectsApi.list(token, orgId),
    enabled: Boolean(token && orgId),
  });

  const documentsQuery = useDocuments(orgId, filters);

  // Separate unfiltered snapshot so header stats stay accurate while filtering.
  const statsSnapshotQuery = useQuery({
    queryKey: queryKeys.documents.list(orgId, SNAPSHOT_PARAMS),
    queryFn: () => documentsApi.list(token, orgId, SNAPSHOT_PARAMS),
    enabled: Boolean(token && orgId),
  });

  const downloadMutation = useDownloadDocument(orgId);
  const reindexMutation = useReindexDocument(orgId);
  const deleteMutation = useDeleteDocument(orgId);

  const projects = projectsQuery.data ?? [];
  const items = documentsQuery.data?.items ?? [];
  const total = documentsQuery.data?.total ?? 0;
  const hasActiveFilters = Boolean(
    filters.q || filters.project_id || filters.status,
  );
  const hasInFlight = hasInFlightDocuments(items);

  // Real workspace counts from backend (no mock data).
  const snapshotItems = statsSnapshotQuery.data?.items ?? items;
  const snapshotTotal = statsSnapshotQuery.data?.total ?? total;
  const snapshotTruncated = snapshotTotal > snapshotItems.length;
  const indexedCount = snapshotItems.filter(
    (d) => d.status === "indexed",
  ).length;
  const inQueueCount = snapshotItems.filter(
    (d) => d.status === "pending" || d.status === "processing",
  ).length;
  const failedCount = snapshotItems.filter((d) => d.status === "failed").length;
  const totalChunks = snapshotItems.reduce(
    (sum, d) => sum + (d.status === "indexed" ? d.chunk_count : 0),
    0,
  );

  const handleDownload = async (doc: DocumentItem) => {
    setDownloadingId(doc.id);
    try {
      await downloadMutation.mutateAsync(doc.id);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleReindex = async (doc: DocumentItem) => {
    setReindexingId(doc.id);
    try {
      await reindexMutation.mutateAsync(doc.id);
    } finally {
      setReindexingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingDoc) return;
    await deleteMutation.mutateAsync(deletingDoc.id);
    setDeletingDoc(null);
  };

  const canManageInspecting = Boolean(
    inspectingDoc &&
      (userRole === "owner" ||
        userRole === "admin" ||
        (userId && inspectingDoc.uploaded_by === userId)),
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Knowledge Base"
        description={`Indexed technical documentation and RAG sources for ${orgName}.`}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void documentsQuery.refetch();
                void statsSnapshotQuery.refetch();
              }}
              disabled={documentsQuery.isFetching}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  documentsQuery.isFetching ? "animate-spin" : ""
                }`}
                aria-hidden="true"
              />
              Refresh
            </Button>
            <Button
              variant="brand"
              size="sm"
              nativeButton={false}
              render={<Link href="/ai-assistant" />}
            >
              <Bot className="h-3.5 w-3.5" aria-hidden="true" />
              Ask Assistant
            </Button>
            <Button size="sm" onClick={() => setUploadOpen(true)}>
              <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
              Upload Document
            </Button>
          </>
        }
      />

      {/* Unified Document Metrics Strip (real backend counts) */}
      <div
        aria-label="Knowledge Base summary"
        className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card lg:grid-cols-4 lg:divide-x lg:divide-y-0"
      >
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-muted-foreground">
            Documents
          </p>
          {statsSnapshotQuery.isLoading && documentsQuery.isLoading ? (
            <Skeleton className="mt-1 h-6 w-12" />
          ) : (
            <p className="mt-0.5 flex items-baseline gap-1.5 text-lg font-semibold tracking-tight tabular-nums">
              <span>{snapshotTotal}</span>
              <span className="text-[11px] font-normal text-muted-foreground">
                {totalChunks} chunks
              </span>
            </p>
          )}
        </div>

        <div className="border-l border-border px-4 py-3 lg:border-l-0">
          <p className="text-[11px] font-medium text-muted-foreground">
            Indexed
          </p>
          {statsSnapshotQuery.isLoading && documentsQuery.isLoading ? (
            <Skeleton className="mt-1 h-6 w-10" />
          ) : (
            <p className="mt-0.5 text-lg font-semibold tracking-tight text-status-done tabular-nums">
              {indexedCount}
            </p>
          )}
        </div>

        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-muted-foreground">
            In Queue
          </p>
          {statsSnapshotQuery.isLoading && documentsQuery.isLoading ? (
            <Skeleton className="mt-1 h-6 w-10" />
          ) : (
            <p className="mt-0.5 flex items-baseline gap-1.5 text-lg font-semibold tracking-tight text-status-progress tabular-nums">
              <span>{inQueueCount}</span>
              <span className="text-[11px] font-normal text-muted-foreground">
                pending / processing
              </span>
            </p>
          )}
        </div>

        <div className="border-l border-border px-4 py-3 lg:border-l-0">
          <p className="text-[11px] font-medium text-muted-foreground">
            Failed
          </p>
          {statsSnapshotQuery.isLoading && documentsQuery.isLoading ? (
            <Skeleton className="mt-1 h-6 w-10" />
          ) : (
            <p
              className={`mt-0.5 text-lg font-semibold tracking-tight tabular-nums ${
                failedCount > 0 ? "text-priority-urgent" : "text-foreground"
              }`}
            >
              {failedCount}
            </p>
          )}
        </div>
      </div>

      {snapshotTruncated ? (
        <p className="-mt-3 text-[11px] text-muted-foreground">
          Status and chunk counts reflect the latest {snapshotItems.length} of{" "}
          {snapshotTotal} documents.
        </p>
      ) : null}

      <DocumentFiltersBar
        filters={filters}
        onChange={setFilters}
        projects={projects}
        hasInFlight={hasInFlight}
        isFetching={documentsQuery.isFetching}
      />

      {documentsQuery.isLoading ? (
        <KnowledgeBaseSkeleton />
      ) : documentsQuery.isError ? (
        <ErrorBanner
          title="Failed to load documents"
          message={documentsQuery.error.message}
          onRetry={() => void documentsQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={
            hasActiveFilters
              ? "No documents match these filters"
              : "No knowledge documents uploaded yet"
          }
          description={
            hasActiveFilters
              ? "Try clearing your search term, project filter, or status filter."
              : "Upload a PDF, Markdown, or plain-text specification so engineers can query it with cited AI answers."
          }
          action={
            hasActiveFilters ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setFilters((prev) => ({
                    ...prev,
                    q: undefined,
                    project_id: undefined,
                    status: undefined,
                    offset: 0,
                  }))
                }
              >
                Reset filters
              </Button>
            ) : (
              <Button size="sm" onClick={() => setUploadOpen(true)}>
                <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                Upload Document
              </Button>
            )
          }
        />
      ) : (
        <DocumentsTable
          items={items}
          total={total}
          limit={filters.limit ?? 20}
          offset={filters.offset ?? 0}
          onPageChange={(nextOffset) =>
            setFilters((prev) => ({ ...prev, offset: nextOffset }))
          }
          onInspect={setInspectingDoc}
          onDownload={(doc) => void handleDownload(doc)}
          onReindex={(doc) => void handleReindex(doc)}
          onDeleteRequest={setDeletingDoc}
          downloadingId={downloadingId}
          reindexingId={reindexingId}
          currentUserId={userId}
          currentUserRole={userRole}
        />
      )}

      <DocumentUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        orgId={orgId}
        projects={projects}
        documents={items}
      />

      <DocumentMetadataDialog
        orgId={orgId}
        document={inspectingDoc}
        open={Boolean(inspectingDoc)}
        onOpenChange={(open) => {
          if (!open) setInspectingDoc(null);
        }}
        onDownload={(doc) => void handleDownload(doc)}
        onReindex={(doc) => void handleReindex(doc)}
        isDownloading={downloadingId === inspectingDoc?.id}
        isReindexing={reindexingId === inspectingDoc?.id}
        canManage={canManageInspecting}
      />

      <DeleteDocumentDialog
        document={deletingDoc}
        open={Boolean(deletingDoc)}
        onOpenChange={(open) => {
          if (!open) setDeletingDoc(null);
        }}
        onConfirm={handleConfirmDelete}
        isDeleting={deleteMutation.isPending}
      />
    </div>
  );
}

export function KnowledgeBaseView() {
  const { token, user, activeOrgId } = useAuthStore();
  const organizations = user?.organizations ?? [];
  const activeOrg =
    organizations.find((org) => org.id === activeOrgId) ?? organizations[0];

  if (user && organizations.length === 0) {
    return (
      <AppShell breadcrumb="Get Started">
        <EmptyWorkspaceGate />
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumb="Knowledge Base" contentWidth="wide">
      {activeOrg && token ? (
        <Suspense fallback={<KnowledgeBaseSkeleton />}>
          <WorkspaceKnowledgeContent
            key={activeOrg.id}
            orgId={activeOrg.id}
            orgName={activeOrg.name}
            userId={user?.id}
            userRole={activeOrg.role}
            token={token}
          />
        </Suspense>
      ) : (
        <KnowledgeBaseSkeleton />
      )}
    </AppShell>
  );
}
