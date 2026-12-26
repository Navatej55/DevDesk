"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  CircleDot,
  MessageSquare,
  Plus,
} from "lucide-react";
import { toast } from "sonner";

import { EmptyWorkspaceGate } from "@/components/dashboard/empty-workspace-gate";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { InlineStatusSelect } from "@/components/issues/inline-status-select";
import { formatShortDate } from "@/components/issues/issue-constants";
import { IssueFiltersBar } from "@/components/issues/issue-filters-bar";
import { IssueTypeBadge } from "@/components/issues/issue-type-badge";
import { PriorityIndicator } from "@/components/issues/priority-indicator";
import { AppShell } from "@/components/layout/app-shell";
import { getMonogram } from "@/components/layout/navigation-config";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTableShell, PaginationBar } from "@/components/ui/data-table-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorBanner } from "@/components/ui/state-blocks";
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

const PAGE_SIZE = 20;

interface WorkspaceIssuesViewProps {
  mode: "all" | "my";
}

export function WorkspaceIssuesView({ mode }: WorkspaceIssuesViewProps) {
  const isMyIssues = mode === "my";
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const { token, user, activeOrgId } = useAuthStore();
  const organizations = user?.organizations ?? [];
  const activeOrg =
    organizations.find((org) => org.id === activeOrgId) ?? organizations[0];
  const orgId = activeOrg?.id;

  // Clear workspace-specific URL parameters when switching organizations so stale
  // project_id / assignee_id values from a previous tenant are never queried in the new one.
  const prevOrgIdRef = useRef<string | undefined>(orgId);
  useEffect(() => {
    if (prevOrgIdRef.current && orgId && prevOrgIdRef.current !== orgId) {
      const next = new URLSearchParams(searchParams.toString());
      let changed = false;
      for (const param of ["project_id", "assignee_id", "offset"]) {
        if (next.has(param)) {
          next.delete(param);
          changed = true;
        }
      }
      if (changed) {
        const qs = next.toString();
        router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
      }
    }
    prevOrgIdRef.current = orgId;
  }, [orgId, pathname, router, searchParams]);

  const sortBy = (searchParams.get("sort_by") as IssueSortField) || "created_at";
  const sortOrder: SortOrder =
    searchParams.get("sort_order") === "asc" ? "asc" : "desc";
  const offset = Math.max(
    0,
    Number.parseInt(searchParams.get("offset") ?? "0", 10) || 0,
  );

  const urlFilters: IssueFilterParams = useMemo(
    () => ({
      project_id: searchParams.get("project_id") || undefined,
      status: (searchParams.get("status") as IssueStatus) || undefined,
      priority: (searchParams.get("priority") as IssuePriority) || undefined,
      type: (searchParams.get("type") as IssueType) || undefined,
      assignee_id: isMyIssues
        ? "me"
        : searchParams.get("assignee_id") || undefined,
      q: searchParams.get("q") || undefined,
    }),
    [isMyIssues, searchParams],
  );

  const [searchDraft, setSearchDraft] = useState<string | null>(null);
  const searchInput = searchDraft ?? urlFilters.q ?? "";
  const [createOpen, setCreateOpen] = useState(false);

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

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects.all(orgId),
    queryFn: () => projectsApi.list(token!, orgId!),
    enabled: Boolean(token && orgId),
  });

  const membersQuery = useQuery({
    queryKey: queryKeys.orgs.members(orgId),
    queryFn: () => api.listMembers(token!, orgId!),
    enabled: Boolean(token && orgId && !isMyIssues),
  });

  const statsQuery = useQuery({
    queryKey: queryKeys.issues.stats(orgId),
    queryFn: () => issuesApi.stats(token!, orgId!),
    enabled: Boolean(token && orgId && isMyIssues),
  });

  const queryFilters: IssueFilterParams = useMemo(
    () => ({
      ...urlFilters,
      limit: PAGE_SIZE,
      offset,
      sort_by: sortBy,
      sort_order: sortOrder,
    }),
    [urlFilters, offset, sortBy, sortOrder],
  );

  const issuesQuery = useQuery({
    queryKey: queryKeys.issues.list(orgId, queryFilters),
    queryFn: () => issuesApi.list(token!, orgId!, queryFilters),
    enabled: Boolean(token && orgId),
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
          : "Failed to update issue status.",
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

  const currentUrl = searchParams.toString()
    ? `${pathname}?${searchParams.toString()}`
    : pathname;

  const hasActiveFilters = Boolean(
    urlFilters.q ||
      urlFilters.project_id ||
      urlFilters.status ||
      urlFilters.priority ||
      urlFilters.type ||
      (!isMyIssues && urlFilters.assignee_id),
  );

  const handleFiltersChange = (next: IssueFilterParams) => {
    if (next.q !== searchInput) {
      setSearchDraft(next.q ?? "");
    }
    updateUrlParams({
      project_id: next.project_id,
      status: next.status,
      priority: next.priority,
      type: next.type,
      assignee_id: isMyIssues ? undefined : next.assignee_id,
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

  const renderSortIcon = (field: IssueSortField) => {
    if (sortBy !== field) return null;
    return sortOrder === "asc" ? (
      <ArrowUp className="ml-1 inline h-3 w-3 text-brand" />
    ) : (
      <ArrowDown className="ml-1 inline h-3 w-3 text-brand" />
    );
  };

  const issues = issuesQuery.data?.items ?? [];
  const total = issuesQuery.data?.total ?? 0;

  const handleStatusChange = (issue: Issue, nextStatus: IssueStatus) => {
    if (!token || !orgId) return;
    statusMutation.mutate({ issueId: issue.id, nextStatus });
  };

  return (
    <AppShell
      breadcrumb={isMyIssues ? "My Issues" : "All Issues"}
      contentWidth="wide"
    >
      <div className="space-y-5">
        <PageHeader
          title={isMyIssues ? "My Issues" : "All Issues"}
          description={
            isMyIssues
              ? `Issues assigned to ${user?.full_name ?? "you"} in ${activeOrg?.name ?? "this workspace"}`
              : `Tasks and bug reports across ${activeOrg?.name ?? "this workspace"}`
          }
          actions={
            <>
              {isMyIssues && statsQuery.data ? (
                <Badge variant="brand" className="tabular-nums">
                  {statsQuery.data.assigned_to_me_open} open assigned
                </Badge>
              ) : null}
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New Issue
              </Button>
            </>
          }
        />

        <IssueFiltersBar
          filters={{ ...urlFilters, q: searchInput }}
          onChange={handleFiltersChange}
          projects={projectsQuery.data}
          members={membersQuery.data}
          showProjectFilter={true}
          showAssigneeFilter={!isMyIssues}
        />

        {issuesQuery.isLoading ? (
          <DataTableShell>
            <div className="divide-y divide-border">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="flex items-center gap-4 px-4 py-2.5">
                  <Skeleton className="h-4 w-14 shrink-0" />
                  <Skeleton className="h-4 flex-1" />
                  <Skeleton className="h-5 w-12 rounded-md" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                  <Skeleton className="hidden h-4 w-20 md:block" />
                </div>
              ))}
            </div>
          </DataTableShell>
        ) : issuesQuery.isError ? (
          <ErrorBanner
            title="Unable to load issues"
            message="Please check your connection and try again."
            onRetry={() => void issuesQuery.refetch()}
          />
        ) : issues.length === 0 ? (
          <EmptyState
            icon={CircleDot}
            title={
              hasActiveFilters
                ? "No issues match your current filters"
                : isMyIssues
                  ? "No issues are currently assigned to you"
                  : "No issues in this workspace yet"
            }
            description={
              hasActiveFilters
                ? "Adjust or clear your filters to view more issues."
                : isMyIssues
                  ? "When issues are assigned to you, they will appear here."
                  : "Create an issue to begin tracking tasks and bugs."
            }
            action={
              hasActiveFilters ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleFiltersChange({})}
                >
                  Clear filters
                </Button>
              ) : (
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  New Issue
                </Button>
              )
            }
          />
        ) : (
          <DataTableShell
            footer={
              <PaginationBar
                total={total}
                limit={PAGE_SIZE}
                offset={offset}
                itemLabel={total === 1 ? "issue" : "issues"}
                onPageChange={(nextOffset) =>
                  updateUrlParams({
                    offset: nextOffset > 0 ? String(nextOffset) : undefined,
                  })
                }
              />
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-border bg-surface-sunken/55 text-xs font-medium text-muted-foreground">
                    <th className="px-3.5 py-2 font-medium">
                      <button
                        type="button"
                        onClick={() => handleSortChange("issue_number")}
                        className="inline-flex items-center transition-colors hover:text-foreground"
                      >
                        Key
                        {renderSortIcon("issue_number")}
                      </button>
                    </th>
                    <th className="px-3.5 py-2 font-medium">
                      <button
                        type="button"
                        onClick={() => handleSortChange("title")}
                        className="inline-flex items-center transition-colors hover:text-foreground"
                      >
                        Title
                        {renderSortIcon("title")}
                      </button>
                    </th>
                    <th className="px-3.5 py-2 font-medium">Project</th>
                    <th className="px-3.5 py-2 font-medium">Type</th>
                    <th className="px-3.5 py-2 font-medium">
                      <button
                        type="button"
                        onClick={() => handleSortChange("status")}
                        className="inline-flex items-center transition-colors hover:text-foreground"
                      >
                        Status
                        {renderSortIcon("status")}
                      </button>
                    </th>
                    <th className="px-3.5 py-2 font-medium">
                      <button
                        type="button"
                        onClick={() => handleSortChange("priority")}
                        className="inline-flex items-center transition-colors hover:text-foreground"
                      >
                        Priority
                        {renderSortIcon("priority")}
                      </button>
                    </th>
                    <th className="hidden px-3.5 py-2 font-medium md:table-cell">
                      Assignee
                    </th>
                    <th className="hidden px-3.5 py-2 font-medium xl:table-cell">
                      Reporter
                    </th>
                    <th className="hidden px-3.5 py-2 text-right font-medium xl:table-cell">
                      <button
                        type="button"
                        onClick={() => handleSortChange("created_at")}
                        className="inline-flex items-center transition-colors hover:text-foreground"
                      >
                        Created
                        {renderSortIcon("created_at")}
                      </button>
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-border">
                  {issues.map((issue) => {
                    const detailHref = `/issues/${issue.id}?from=${encodeURIComponent(currentUrl)}`;
                    const isUpdating =
                      statusMutation.isPending &&
                      statusMutation.variables?.issueId === issue.id;

                    return (
                      <tr
                        key={issue.id}
                        className="transition-colors hover:bg-accent/40"
                      >
                        <td className="px-3.5 py-2 font-mono text-xs whitespace-nowrap tabular-nums">
                          <Link
                            href={detailHref}
                            className="text-muted-foreground hover:text-foreground hover:underline"
                          >
                            {issue.issue_key}
                          </Link>
                        </td>
                        <td className="min-w-[200px] px-3.5 py-2">
                          <Link
                            href={detailHref}
                            className="flex items-center gap-2 font-medium text-foreground hover:text-brand hover:underline"
                          >
                            <span className="line-clamp-1">{issue.title}</span>
                            {issue.comment_count > 0 ? (
                              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-normal text-muted-foreground tabular-nums">
                                <MessageSquare className="h-3 w-3" />
                                {issue.comment_count}
                              </span>
                            ) : null}
                          </Link>
                        </td>
                        <td className="px-3.5 py-2 whitespace-nowrap">
                          <Link href={`/projects/${issue.project.id}`}>
                            <Badge
                              variant="outline"
                              className="rounded-md px-1.5 font-mono text-[10px] font-semibold hover:bg-accent"
                            >
                              {issue.project.key}
                            </Badge>
                          </Link>
                        </td>
                        <td className="px-3.5 py-2">
                          <IssueTypeBadge type={issue.type} />
                        </td>
                        <td className="px-3.5 py-2">
                          <InlineStatusSelect
                            status={issue.status}
                            issueKey={issue.issue_key}
                            disabled={isUpdating}
                            onChange={(next) => handleStatusChange(issue, next)}
                          />
                        </td>
                        <td className="px-3.5 py-2">
                          <PriorityIndicator priority={issue.priority} />
                        </td>
                        <td className="hidden px-3.5 py-2 text-xs whitespace-nowrap md:table-cell">
                          {issue.assignee ? (
                            <span className="inline-flex items-center gap-1.5 text-foreground/90">
                              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border bg-secondary font-mono text-[9px] font-semibold text-secondary-foreground">
                                {getMonogram(issue.assignee.full_name, "?")}
                              </span>
                              <span className="max-w-[130px] truncate">
                                {issue.assignee.full_name}
                              </span>
                            </span>
                          ) : (
                            <span className="text-muted-foreground">
                              Unassigned
                            </span>
                          )}
                        </td>
                        <td className="hidden px-3.5 py-2 text-xs text-muted-foreground whitespace-nowrap xl:table-cell">
                          {issue.reporter ? issue.reporter.full_name : "—"}
                        </td>
                        <td className="hidden px-3.5 py-2 text-right text-xs text-muted-foreground whitespace-nowrap tabular-nums xl:table-cell">
                          {formatShortDate(issue.created_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </DataTableShell>
        )}

        <CreateIssueDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          defaultProjectId={urlFilters.project_id}
        />
      </div>
    </AppShell>
  );
}
