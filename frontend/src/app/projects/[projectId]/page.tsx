"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Columns3,
  List,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { EmptyWorkspaceGate } from "@/components/dashboard/empty-workspace-gate";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { IssueFiltersBar } from "@/components/issues/issue-filters-bar";
import { AppShell } from "@/components/layout/app-shell";
import { KanbanBoard } from "@/components/projects/kanban-board";
import {
  DeleteProjectDialog,
  ProjectFormDialog,
} from "@/components/projects/project-dialogs";
import { ProjectIssueList } from "@/components/projects/project-issue-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiRequestError } from "@/lib/api-client";
import { issuesApi } from "@/lib/api/issues";
import { projectsApi } from "@/lib/api/projects";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";
import type {
  Issue,
  IssueFilterParams,
  IssueListResponse,
  IssuePriority,
  IssueSortField,
  IssueStatus,
  IssueType,
  SortOrder,
} from "@/types/api";

type ViewMode = "kanban" | "list";
const LIST_PAGE_SIZE = 20;
const KANBAN_LIMIT = 100;

function ProjectDetailContent() {
  const params = useParams<{ projectId: string }>();
  const projectId = params.projectId;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const { token, user, activeOrgId } = useAuthStore();
  const organizations = user?.organizations ?? [];
  const activeOrg =
    organizations.find((org) => org.id === activeOrgId) ?? organizations[0];
  const orgId = activeOrg?.id;
  const canManageProjects =
    activeOrg?.role === "owner" || activeOrg?.role === "admin";

  // Redirect cleanly to /projects if the user switches organizations while on a project detail page.
  const prevOrgIdRef = useRef<string | undefined>(orgId);
  useEffect(() => {
    if (prevOrgIdRef.current && orgId && prevOrgIdRef.current !== orgId) {
      router.replace("/projects");
    }
    prevOrgIdRef.current = orgId;
  }, [orgId, router]);

  const viewMode: ViewMode =
    searchParams.get("view") === "list" ? "list" : "kanban";
  const sortBy = (searchParams.get("sort_by") as IssueSortField) || "created_at";
  const sortOrder: SortOrder =
    searchParams.get("sort_order") === "asc" ? "asc" : "desc";
  const offset = Math.max(
    0,
    Number.parseInt(searchParams.get("offset") ?? "0", 10) || 0,
  );

  const urlFilters: IssueFilterParams = useMemo(
    () => ({
      project_id: projectId,
      q: searchParams.get("q") || undefined,
      status: (searchParams.get("status") as IssueStatus) || undefined,
      priority: (searchParams.get("priority") as IssuePriority) || undefined,
      type: (searchParams.get("type") as IssueType) || undefined,
      assignee_id: searchParams.get("assignee_id") || undefined,
    }),
    [projectId, searchParams],
  );

  const [searchDraft, setSearchDraft] = useState<string | null>(null);
  const searchInput = searchDraft ?? urlFilters.q ?? "";

  const updateUrlParams = useCallback(
    (updates: Record<string, string | undefined>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, val] of Object.entries(updates)) {
        if (!val) {
          next.delete(key);
        } else {
          next.set(key, val);
        }
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  // Debounce search text sync to URL -> server query
  useEffect(() => {
    if (searchDraft === null) return;
    const trimmed = searchDraft.trim() || undefined;
    const timer = setTimeout(() => {
      setSearchDraft(null);
      if (trimmed !== urlFilters.q) {
        updateUrlParams({ q: trimmed, offset: undefined });
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchDraft, urlFilters.q, updateUrlParams]);

  const [createIssueOpen, setCreateIssueOpen] = useState(false);
  const [defaultIssueStatus, setDefaultIssueStatus] =
    useState<IssueStatus>("todo");
  const [editProjectOpen, setEditProjectOpen] = useState(false);
  const [deleteProjectOpen, setDeleteProjectOpen] = useState(false);

  const projectQuery = useQuery({
    queryKey: queryKeys.projects.detail(orgId, projectId),
    queryFn: () => projectsApi.get(token!, orgId!, projectId),
    enabled: Boolean(token && orgId && projectId),
    retry: false,
  });

  const membersQuery = useQuery({
    queryKey: queryKeys.orgs.members(orgId),
    queryFn: () => api.listMembers(token!, orgId!),
    enabled: Boolean(token && orgId),
  });

  const activeQueryFilters: IssueFilterParams = useMemo(
    () => ({
      ...urlFilters,
      limit: viewMode === "kanban" ? KANBAN_LIMIT : LIST_PAGE_SIZE,
      offset: viewMode === "kanban" ? 0 : offset,
      sort_by: sortBy,
      sort_order: sortOrder,
    }),
    [urlFilters, viewMode, offset, sortBy, sortOrder],
  );

  const issuesQuery = useQuery({
    queryKey: queryKeys.issues.list(orgId, activeQueryFilters),
    queryFn: () => issuesApi.list(token!, orgId!, activeQueryFilters),
    enabled: Boolean(token && orgId && projectQuery.data),
  });

  const statusMutation = useMutation({
    mutationKey: ["issue-status", orgId],
    mutationFn: ({
      issueId,
      nextStatus,
    }: {
      issueId: string;
      nextStatus: IssueStatus;
    }) => issuesApi.update(token!, orgId!, issueId, { status: nextStatus }),
    onMutate: async ({ issueId, nextStatus }) => {
      await queryClient.cancelQueries({
        queryKey: queryKeys.issues.listRoot(orgId),
      });

      const previousCaches = queryClient.getQueriesData<IssueListResponse>({
        queryKey: queryKeys.issues.listRoot(orgId),
      });

      queryClient.setQueriesData<IssueListResponse>(
        { queryKey: queryKeys.issues.listRoot(orgId) },
        (old) => {
          if (!old || !Array.isArray(old.items)) return old;
          return {
            ...old,
            items: old.items.map((item) =>
              item.id === issueId ? { ...item, status: nextStatus } : item,
            ),
          };
        },
      );

      return { previousCaches };
    },
    onError: (err, _vars, context) => {
      if (context?.previousCaches) {
        for (const [key, snapshot] of context.previousCaches) {
          queryClient.setQueryData(key, snapshot);
        }
      }
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to update issue status. Reverted change.",
      );
    },
    onSettled: async () => {
      if (
        queryClient.isMutating({ mutationKey: ["issue-status", orgId] }) <= 1
      ) {
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: queryKeys.issues.root(orgId),
          }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.projects.detail(orgId, projectId),
          }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.projects.all(orgId),
          }),
        ]);
      }
    },
  });

  if (user && organizations.length === 0) {
    return (
      <AppShell breadcrumb="Get Started">
        <EmptyWorkspaceGate />
      </AppShell>
    );
  }

  const project = projectQuery.data;
  const doneCount = project
    ? project.issue_count - project.open_issue_count
    : 0;
  const completionPct =
    project && project.issue_count > 0
      ? Math.round((doneCount / project.issue_count) * 100)
      : 0;

  const currentUrl = searchParams.toString()
    ? `${pathname}?${searchParams.toString()}`
    : pathname;

  const hasActiveFilters = Boolean(
    urlFilters.q ||
      urlFilters.status ||
      urlFilters.priority ||
      urlFilters.type ||
      urlFilters.assignee_id,
  );

  const handleFiltersChange = (next: IssueFilterParams) => {
    if (next.q !== searchInput) {
      setSearchDraft(next.q ?? "");
    }
    updateUrlParams({
      status: next.status,
      priority: next.priority,
      type: next.type,
      assignee_id: next.assignee_id,
      offset: undefined,
      ...(next.q === undefined ? { q: undefined } : {}),
    });
    if (next.q === undefined) {
      setSearchDraft(null);
    }
  };

  const handleSortChange = (field: IssueSortField) => {
    const nextOrder: SortOrder =
      sortBy === field && sortOrder === "desc" ? "asc" : "desc";
    updateUrlParams({
      sort_by: field,
      sort_order: nextOrder,
      offset: undefined,
    });
  };

  const handleStatusChange = (issue: Issue, nextStatus: IssueStatus) => {
    if (!token || !orgId) return;
    statusMutation.mutate({ issueId: issue.id, nextStatus });
  };

  return (
    <AppShell breadcrumb={project ? `${project.key} — ${project.name}` : "Project"}>
      <div className="space-y-5">
        <div>
          <Link
            href="/projects"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Projects
          </Link>
        </div>

        {projectQuery.isLoading ? (
          <div className="space-y-3 border-b pb-5">
            <Skeleton className="h-7 w-64" />
            <Skeleton className="h-4 w-96" />
          </div>
        ) : projectQuery.isError || !project ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <p className="text-sm font-medium">
                {projectQuery.error instanceof ApiRequestError &&
                projectQuery.error.status === 404
                  ? "Project not found in this workspace"
                  : "Unable to load project"}
              </p>
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<Link href="/projects" />}
              >
                Return to Projects
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Badge
                    variant="outline"
                    className="font-mono text-xs font-semibold"
                  >
                    {project.key}
                  </Badge>
                  <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
                    {project.name}
                  </h1>
                </div>
                {project.description ? (
                  <p className="max-w-2xl text-sm text-muted-foreground">
                    {project.description}
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span className="tabular-nums">
                    <strong className="font-medium text-foreground">
                      {project.open_issue_count}
                    </strong>{" "}
                    open
                  </span>
                  <span>·</span>
                  <span className="tabular-nums">
                    <strong className="font-medium text-foreground">
                      {project.issue_count}
                    </strong>{" "}
                    total issues
                  </span>
                  {project.issue_count > 0 ? (
                    <>
                      <span>·</span>
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full bg-emerald-500 transition-all"
                            style={{ width: `${completionPct}%` }}
                          />
                        </div>
                        <span className="tabular-nums">{completionPct}% done</span>
                      </div>
                    </>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Switch issue view"
                  className="inline-flex rounded-md border bg-muted/40 p-0.5"
                >
                  <Button
                    type="button"
                    variant={viewMode === "kanban" ? "secondary" : "ghost"}
                    size="sm"
                    onClick={() =>
                      updateUrlParams({ view: "kanban", offset: undefined })
                    }
                    className="h-7 px-2.5 text-xs"
                  >
                    <Columns3 className="mr-1.5 h-3.5 w-3.5" />
                    Kanban
                  </Button>
                  <Button
                    type="button"
                    variant={viewMode === "list" ? "secondary" : "ghost"}
                    size="sm"
                    onClick={() => updateUrlParams({ view: "list" })}
                    className="h-7 px-2.5 text-xs"
                  >
                    <List className="mr-1.5 h-3.5 w-3.5" />
                    List
                  </Button>
                </div>

                <Button
                  size="sm"
                  onClick={() => {
                    setDefaultIssueStatus("todo");
                    setCreateIssueOpen(true);
                  }}
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  New Issue
                </Button>

                {canManageProjects ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label="Project actions"
                          className="h-8 w-8"
                        />
                      }
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-40">
                      <DropdownMenuItem
                        onClick={() => setEditProjectOpen(true)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit project</span>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => setDeleteProjectOpen(true)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete project</span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </div>
            </div>

            <IssueFiltersBar
              filters={{ ...urlFilters, q: searchInput }}
              onChange={handleFiltersChange}
              members={membersQuery.data}
              showProjectFilter={false}
              showAssigneeFilter={true}
            />

            {issuesQuery.isError ? (
              <Card className="border-destructive/40">
                <CardContent className="flex items-center justify-between py-6">
                  <p className="text-sm text-destructive">
                    Failed to load project issues.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void issuesQuery.refetch()}
                  >
                    Retry
                  </Button>
                </CardContent>
              </Card>
            ) : viewMode === "kanban" ? (
              <div className="space-y-3">
                {issuesQuery.data && issuesQuery.data.total > KANBAN_LIMIT ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3.5 py-2 text-xs text-muted-foreground">
                    <span>
                      Showing first {KANBAN_LIMIT} of {issuesQuery.data.total}{" "}
                      matching issues on Kanban. Use filters or switch to List
                      view to browse all issues.
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => updateUrlParams({ view: "list", offset: undefined })}
                      className="h-7 text-xs"
                    >
                      Switch to List
                    </Button>
                  </div>
                ) : null}
                <KanbanBoard
                  issues={issuesQuery.data?.items ?? []}
                  isLoading={issuesQuery.isLoading}
                  updatingIssueId={
                    statusMutation.isPending
                      ? statusMutation.variables?.issueId
                      : null
                  }
                  returnTo={currentUrl}
                  onStatusChange={handleStatusChange}
                  onCreateInColumn={(colStatus) => {
                    setDefaultIssueStatus(colStatus);
                    setCreateIssueOpen(true);
                  }}
                />
              </div>
            ) : (
              <ProjectIssueList
                issues={issuesQuery.data?.items ?? []}
                total={issuesQuery.data?.total ?? 0}
                limit={LIST_PAGE_SIZE}
                offset={offset}
                sortBy={sortBy}
                sortOrder={sortOrder}
                isLoading={issuesQuery.isLoading}
                hasActiveFilters={hasActiveFilters}
                updatingIssueId={
                  statusMutation.isPending
                    ? statusMutation.variables?.issueId
                    : null
                }
                returnTo={currentUrl}
                onSortChange={handleSortChange}
                onPageChange={(nextOffset) =>
                  updateUrlParams({
                    offset: nextOffset > 0 ? String(nextOffset) : undefined,
                  })
                }
                onStatusChange={handleStatusChange}
                onCreateIssue={() => {
                  setDefaultIssueStatus("todo");
                  setCreateIssueOpen(true);
                }}
                onClearFilters={() => handleFiltersChange({ project_id: projectId })}
              />
            )}

            <CreateIssueDialog
              open={createIssueOpen}
              onOpenChange={setCreateIssueOpen}
              defaultProjectId={project.id}
              defaultStatus={defaultIssueStatus}
            />

            <ProjectFormDialog
              open={editProjectOpen}
              onOpenChange={setEditProjectOpen}
              project={project}
            />

            <DeleteProjectDialog
              project={deleteProjectOpen ? project : null}
              onOpenChange={setDeleteProjectOpen}
              onDeleted={() => router.replace("/projects")}
            />
          </>
        )}
      </div>
    </AppShell>
  );
}

export default function ProjectDetailPage() {
  return (
    <Suspense
      fallback={
        <AppShell breadcrumb="Project">
          <div className="space-y-4">
            <Skeleton className="h-7 w-64" />
            <Skeleton className="h-64 w-full rounded-lg" />
          </div>
        </AppShell>
      }
    >
      <ProjectDetailContent />
    </Suspense>
  );
}
