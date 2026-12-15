"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, BookOpen, Bot, RefreshCw } from "lucide-react";

import { EmptyWorkspaceGate } from "@/components/dashboard/empty-workspace-gate";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { KnowledgeBaseSkeleton } from "@/components/layout/route-loading-skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DeleteDocumentDialog } from "@/features/knowledge/components/delete-document-dialog";
import { DocumentFiltersBar } from "@/features/knowledge/components/document-filters-bar";
import { DocumentMetadataDialog } from "@/features/knowledge/components/document-metadata-dialog";
import { DocumentUploadCard } from "@/features/knowledge/components/document-upload-card";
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
    <div className="space-y-6">
      <PageHeader
        title="Knowledge Base"
        description={`Indexed technical documentation and RAG sources for ${orgName}.`}
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void documentsQuery.refetch()}
              disabled={documentsQuery.isFetching}
            >
              <RefreshCw
                className={`mr-1.5 h-3.5 w-3.5 ${
                  documentsQuery.isFetching ? "animate-spin" : ""
                }`}
              />
              Refresh
            </Button>
            <Button
              size="sm"
              nativeButton={false}
              render={<Link href="/ai-assistant" />}
            >
              <Bot className="mr-1.5 h-3.5 w-3.5" />
              Ask AI Assistant
            </Button>
          </div>
        }
      />

      <DocumentUploadCard
        orgId={orgId}
        projects={projects}
        documents={items}
      />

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
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <AlertCircle className="h-6 w-6 text-destructive" />
            <div className="space-y-1">
              <p className="text-sm font-medium">Failed to load documents</p>
              <p className="text-xs text-muted-foreground">
                {documentsQuery.error.message}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void documentsQuery.refetch()}
            >
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <BookOpen className="h-5 w-5" />
            </div>
            <div className="max-w-sm space-y-1">
              <p className="text-sm font-medium">
                {hasActiveFilters
                  ? "No documents match these filters"
                  : "No knowledge documents uploaded yet"}
              </p>
              <p className="text-xs text-muted-foreground">
                {hasActiveFilters
                  ? "Try clearing your search term or status filter."
                  : "Upload a PDF, Markdown, or plain-text specification above so engineers can query it with cited AI answers."}
              </p>
            </div>
            {hasActiveFilters ? (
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
            ) : null}
          </CardContent>
        </Card>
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
    <AppShell breadcrumb="Knowledge Base">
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
