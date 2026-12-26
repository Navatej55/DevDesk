"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  FolderKanban,
  Inbox,
  MessageSquare,
  Plus,
  Sparkles,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import { EmptyWorkspaceGate } from "@/components/dashboard/empty-workspace-gate";
import { IssueDistributionCard } from "@/components/dashboard/issue-distribution-card";
import { PendingInvitations } from "@/components/dashboard/pending-invitations";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { InlineStatusSelect } from "@/components/issues/inline-status-select";
import {
  formatRelativeTime,
  PRIORITY_RANK,
} from "@/components/issues/issue-constants";
import { IssueTypeBadge } from "@/components/issues/issue-type-badge";
import { PriorityIndicator } from "@/components/issues/priority-indicator";
import { StatusBadge } from "@/components/issues/status-badge";
import { AppShell } from "@/components/layout/app-shell";
import { getMonogram } from "@/components/layout/navigation-config";
import { PageHeader } from "@/components/layout/page-header";
import { ProjectFormDialog } from "@/components/projects/project-dialogs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorBanner } from "@/components/ui/state-blocks";
import { documentsApi } from "@/features/knowledge/api/documents";
import { ApiRequestError } from "@/lib/api-client";
import { issuesApi } from "@/lib/api/issues";
import { projectsApi } from "@/lib/api/projects";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";
import type { Issue, IssueListResponse, IssueStatus } from "@/types/api";

function subscribeNoop() {
  return () => {};
}

function getGreetingClient(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function getGreetingServer(): string {
  return "Welcome back";
}

function IssueRowCompact({
  issue,
  updating,
  onStatusChange,
  subtitle,
}: {
  issue: Issue;
  updating: boolean;
  onStatusChange: (issue: Issue, nextStatus: IssueStatus) => void;
  subtitle?: string;
}) {
  const detailHref = `/issues/${issue.id}?from=${encodeURIComponent("/")}`;
  return (
    <div className="flex flex-col gap-2 px-3.5 py-2.5 transition-colors hover:bg-accent/45 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
        <PriorityIndicator
          priority={issue.priority}
          showLabel={false}
          className="mt-0.5 shrink-0 sm:mt-0"
        />
        <span className="shrink-0 font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
          {issue.issue_key}
        </span>
        <div className="min-w-0">
          <Link
            href={detailHref}
            className="flex items-center gap-1.5 text-[13px] font-medium text-foreground hover:text-brand hover:underline"
          >
            <span className="truncate">{issue.title}</span>
            {issue.comment_count > 0 ? (
              <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-normal text-muted-foreground tabular-nums">
                <MessageSquare className="h-3 w-3" aria-hidden="true" />
                {issue.comment_count}
              </span>
            ) : null}
          </Link>
          {subtitle ? (
            <p className="text-[11px] text-muted-foreground">{subtitle}</p>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 pl-6 sm:pl-0">
        <Link href={`/projects/${issue.project.id}`}>
          <Badge
            variant="outline"
            className="rounded-md px-1.5 font-mono text-[10px] hover:bg-accent"
          >
            {issue.project.key}
          </Badge>
        </Link>
        <IssueTypeBadge type={issue.type} className="hidden xl:inline-flex" />
        <InlineStatusSelect
          status={issue.status}
          issueKey={issue.issue_key}
          disabled={updating}
          onChange={(next) => onStatusChange(issue, next)}
        />
        {issue.assignee ? (
          <span
            title={`Assigned to ${issue.assignee.full_name}`}
            className="hidden h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border bg-secondary font-mono text-[9px] font-semibold text-secondary-foreground md:flex"
          >
            {getMonogram(issue.assignee.full_name, "?")}
          </span>
        ) : (
          <span
            title="Unassigned"
            className="hidden h-5 w-5 shrink-0 items-center justify-center rounded-full border border-dashed border-border text-[9px] text-muted-foreground md:flex"
          >
            —
          </span>
        )}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const queryClient = useQueryClient();
  const { token, user, activeOrgId } = useAuthStore();
  const greeting = useSyncExternalStore(
    subscribeNoop,
    getGreetingClient,
    getGreetingServer,
  );

  const organizations = user?.organizations ?? [];
  const activeOrg =
    organizations.find((o) => o.id === activeOrgId) ?? organizations[0];
  const orgId = activeOrg?.id;
  const canManageProjects =
    activeOrg?.role === "owner" || activeOrg?.role === "admin";
  const firstName = user?.full_name.trim().split(/\s+/)[0] || "Engineer";

  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [createIssueOpen, setCreateIssueOpen] = useState(false);

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects.all(orgId),
    queryFn: () => projectsApi.list(token!, orgId!),
    enabled: Boolean(token && orgId),
  });

  const statsQuery = useQuery({
    queryKey: queryKeys.issues.stats(orgId),
    queryFn: () => issuesApi.stats(token!, orgId!),
    enabled: Boolean(token && orgId),
  });

  const recentIssuesFilters = {
    limit: 100,
    offset: 0,
    sort_by: "updated_at" as const,
    sort_order: "desc" as const,
  };

  const recentIssuesQuery = useQuery({
    queryKey: queryKeys.issues.list(orgId, recentIssuesFilters),
    queryFn: () => issuesApi.list(token!, orgId!, recentIssuesFilters),
    enabled: Boolean(token && orgId),
  });

  const myIssuesFilters = {
    assignee_id: "me",
    limit: 50,
    offset: 0,
    sort_by: "updated_at" as const,
    sort_order: "desc" as const,
  };

  const myIssuesQuery = useQuery({
    queryKey: queryKeys.issues.list(orgId, myIssuesFilters),
    queryFn: () => issuesApi.list(token!, orgId!, myIssuesFilters),
    enabled: Boolean(token && orgId),
  });

  const docsSnapshotFilters = {
    limit: 100,
    offset: 0,
    sort_by: "created_at" as const,
    sort_order: "desc" as const,
  };

  const documentsQuery = useQuery({
    queryKey: queryKeys.documents.list(orgId, docsSnapshotFilters),
    queryFn: () => documentsApi.list(token!, orgId!, docsSnapshotFilters),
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

  const projects = projectsQuery.data ?? [];
  const stats = statsQuery.data;
  const totalIssues = stats?.total_issues ?? 0;
  const openIssues = stats?.open_issues ?? 0;
  const completedIssues = Math.max(0, totalIssues - openIssues);
  const completionPct =
    totalIssues > 0 ? Math.round((completedIssues / totalIssues) * 100) : 0;
  const assignedToMeOpen = stats?.assigned_to_me_open ?? 0;

  const allFetchedIssues = recentIssuesQuery.data?.items ?? [];

  // My Focus: open issues assigned to current user, sorted by priority then recency.
  const myFocusIssues = (myIssuesQuery.data?.items ?? [])
    .filter((issue) => issue.status !== "done")
    .sort((a, b) => {
      const rankDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
      if (rankDiff !== 0) return rankDiff;
      return (
        new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      );
    })
    .slice(0, 6);

  // Triage Queue: open issues that are Urgent/High priority or Unassigned.
  const triageIssues = allFetchedIssues
    .filter(
      (issue) =>
        issue.status !== "done" &&
        (!issue.assignee ||
          issue.priority === "urgent" ||
          issue.priority === "high"),
    )
    .sort((a, b) => {
      const rankDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
      if (rankDiff !== 0) return rankDiff;
      return (
        new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      );
    })
    .slice(0, 6);

  const recentIssues = allFetchedIssues.slice(0, 6);

  // Real Knowledge Base snapshot counts (no mock data).
  const docItems = documentsQuery.data?.items ?? [];
  const docTotal = documentsQuery.data?.total ?? 0;
  const docIndexedCount = docItems.filter((d) => d.status === "indexed").length;
  const docInFlightCount = docItems.filter(
    (d) => d.status === "pending" || d.status === "processing",
  ).length;
  const docFailedCount = docItems.filter((d) => d.status === "failed").length;
  const docTruncated = docTotal > docItems.length;

  const handleStatusChange = (issue: Issue, nextStatus: IssueStatus) => {
    if (!token || !orgId) return;
    statusMutation.mutate({ issueId: issue.id, nextStatus });
  };

  return (
    <AppShell breadcrumb="Dashboard" contentWidth="wide">
      <div className="space-y-5">
        <PageHeader
          title={`${greeting}, ${firstName}`}
          description={
            activeOrg
              ? `${activeOrg.name} (/${activeOrg.slug}) · Command center`
              : "Engineering workspace command center"
          }
          actions={
            <>
              <Button
                variant="brand"
                size="sm"
                nativeButton={false}
                render={<Link href="/ai-assistant" />}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Ask AI
              </Button>
              {canManageProjects ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCreateProjectOpen(true)}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  New Project
                </Button>
              ) : null}
              <Button size="sm" onClick={() => setCreateIssueOpen(true)}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New Issue
              </Button>
            </>
          }
        />

        <PendingInvitations />

        {/* Unified Workspace Summary Strip (not 4 isolated KPI cards) */}
        <div
          aria-label="Workspace summary"
          className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card lg:grid-cols-4 lg:divide-x lg:divide-y-0"
        >
          <Link
            href="/projects"
            className="group flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-accent/40"
          >
            <div className="space-y-0.5">
              <p className="text-[11px] font-medium text-muted-foreground">
                Projects
              </p>
              {projectsQuery.isLoading ? (
                <Skeleton className="h-6 w-10" />
              ) : (
                <p className="text-lg font-semibold tracking-tight tabular-nums">
                  {projects.length}
                </p>
              )}
            </div>
            <ArrowRight
              className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
              aria-hidden="true"
            />
          </Link>

          <Link
            href="/issues"
            className="group flex items-center justify-between gap-3 border-l border-border px-4 py-3 transition-colors hover:bg-accent/40 lg:border-l-0"
          >
            <div className="space-y-0.5">
              <p className="text-[11px] font-medium text-muted-foreground">
                Open Issues
              </p>
              {statsQuery.isLoading ? (
                <Skeleton className="h-6 w-16" />
              ) : (
                <p className="flex items-baseline gap-1.5 text-lg font-semibold tracking-tight tabular-nums">
                  <span>{openIssues}</span>
                  <span className="text-[11px] font-normal text-muted-foreground">
                    of {totalIssues}
                  </span>
                </p>
              )}
            </div>
            <ArrowRight
              className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
              aria-hidden="true"
            />
          </Link>

          <div className="flex flex-col justify-center gap-1.5 px-4 py-3">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[11px] font-medium text-muted-foreground">
                Completion
              </p>
              {statsQuery.isLoading ? (
                <Skeleton className="h-4 w-10" />
              ) : (
                <span className="text-xs font-semibold tabular-nums text-foreground">
                  {completionPct}%
                </span>
              )}
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
              <div
                className="h-full rounded-full bg-status-done transition-[width] duration-300"
                style={{ width: `${completionPct}%` }}
              />
            </div>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {completedIssues} completed
            </p>
          </div>

          <Link
            href="/issues/my"
            className="group flex items-center justify-between gap-3 border-l border-border px-4 py-3 transition-colors hover:bg-accent/40 lg:border-l-0"
          >
            <div className="space-y-0.5">
              <p className="text-[11px] font-medium text-muted-foreground">
                Assigned to Me
              </p>
              {statsQuery.isLoading ? (
                <Skeleton className="h-6 w-12" />
              ) : (
                <p className="flex items-baseline gap-1.5 text-lg font-semibold tracking-tight tabular-nums">
                  <span>{assignedToMeOpen}</span>
                  <span className="text-[11px] font-normal text-muted-foreground">
                    open
                  </span>
                </p>
              )}
            </div>
            <ArrowRight
              className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
              aria-hidden="true"
            />
          </Link>
        </div>

        {/* Asymmetric Command Center Grid */}
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,1fr)]">
          {/* Primary Work Column */}
          <div className="min-w-0 space-y-5">
            {/* My Focus */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-border pb-3">
                <div className="space-y-0.5">
                  <CardTitle className="flex items-center gap-2">
                    <CheckCircle2
                      className="h-4 w-4 text-brand"
                      aria-hidden="true"
                    />
                    <span>My Focus</span>
                  </CardTitle>
                  <CardDescription>
                    Your open issues prioritized by urgency
                  </CardDescription>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  nativeButton={false}
                  render={<Link href="/issues/my" />}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  My Issues
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Button>
              </CardHeader>

              <CardContent className="p-0">
                {myIssuesQuery.isLoading ? (
                  <div className="space-y-2 p-3.5">
                    <Skeleton className="h-10 w-full rounded-md" />
                    <Skeleton className="h-10 w-full rounded-md" />
                  </div>
                ) : myIssuesQuery.isError ? (
                  <div className="p-3.5">
                    <ErrorBanner
                      message="Unable to load your assigned issues."
                      onRetry={() => void myIssuesQuery.refetch()}
                    />
                  </div>
                ) : myFocusIssues.length === 0 ? (
                  <div className="p-3.5">
                    <EmptyState
                      compact
                      icon={Inbox}
                      title="You're all caught up"
                      description="No open issues are assigned to you right now."
                      action={
                        <Button
                          variant="outline"
                          size="sm"
                          nativeButton={false}
                          render={<Link href="/issues" />}
                        >
                          Browse All Issues
                        </Button>
                      }
                    />
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {myFocusIssues.map((issue) => (
                      <IssueRowCompact
                        key={issue.id}
                        issue={issue}
                        updating={
                          statusMutation.isPending &&
                          statusMutation.variables?.issueId === issue.id
                        }
                        onStatusChange={handleStatusChange}
                      />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Triage Queue */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-border pb-3">
                <div className="space-y-0.5">
                  <CardTitle className="flex items-center gap-2">
                    <Zap
                      className="h-4 w-4 text-priority-high"
                      aria-hidden="true"
                    />
                    <span>Triage Queue</span>
                  </CardTitle>
                  <CardDescription>
                    Urgent, high-priority, or unassigned open work
                  </CardDescription>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  nativeButton={false}
                  render={<Link href="/issues" />}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  All Issues
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Button>
              </CardHeader>

              <CardContent className="p-0">
                {recentIssuesQuery.isLoading ? (
                  <div className="space-y-2 p-3.5">
                    <Skeleton className="h-10 w-full rounded-md" />
                    <Skeleton className="h-10 w-full rounded-md" />
                  </div>
                ) : recentIssuesQuery.isError ? (
                  <div className="p-3.5">
                    <ErrorBanner
                      message="Unable to load triage queue."
                      onRetry={() => void recentIssuesQuery.refetch()}
                    />
                  </div>
                ) : triageIssues.length === 0 ? (
                  <div className="p-3.5">
                    <EmptyState
                      compact
                      icon={CheckCircle2}
                      title="Triage queue is clear"
                      description="No unassigned, urgent, or high-priority open issues."
                    />
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {triageIssues.map((issue) => (
                      <IssueRowCompact
                        key={issue.id}
                        issue={issue}
                        subtitle={
                          !issue.assignee
                            ? "Unassigned · Needs owner"
                            : `Updated ${formatRelativeTime(issue.updated_at)}`
                        }
                        updating={
                          statusMutation.isPending &&
                          statusMutation.variables?.issueId === issue.id
                        }
                        onStatusChange={handleStatusChange}
                      />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Recent Activity */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-border pb-3">
                <div className="space-y-0.5">
                  <CardTitle>Recently Updated</CardTitle>
                  <CardDescription>
                    Latest changes across workspace tasks and bugs
                  </CardDescription>
                </div>
              </CardHeader>

              <CardContent className="p-0">
                {recentIssuesQuery.isLoading ? (
                  <div className="space-y-2 p-3.5">
                    <Skeleton className="h-10 w-full rounded-md" />
                    <Skeleton className="h-10 w-full rounded-md" />
                  </div>
                ) : recentIssuesQuery.isError ? (
                  <div className="p-3.5">
                    <ErrorBanner
                      message="Unable to load recent activity."
                      onRetry={() => void recentIssuesQuery.refetch()}
                    />
                  </div>
                ) : recentIssues.length === 0 ? (
                  <div className="p-3.5">
                    <EmptyState
                      compact
                      title="No issues created yet"
                      description="Create your first task or bug to start tracking activity."
                      action={
                        <Button
                          size="sm"
                          onClick={() => setCreateIssueOpen(true)}
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          New Issue
                        </Button>
                      }
                    />
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {recentIssues.map((issue) => (
                      <Link
                        key={issue.id}
                        href={`/issues/${issue.id}?from=${encodeURIComponent("/")}`}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-accent/45"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="shrink-0 font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
                            {issue.issue_key}
                          </span>
                          <span className="truncate text-[13px] font-medium text-foreground">
                            {issue.title}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2.5">
                          <StatusBadge status={issue.status} />
                          <span className="hidden text-[11px] text-muted-foreground tabular-nums sm:inline">
                            {formatRelativeTime(issue.updated_at)}
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Secondary Signal Rail */}
          <div className="min-w-0 space-y-5">
            <IssueDistributionCard
              issues={allFetchedIssues}
              totalCount={recentIssuesQuery.data?.total ?? 0}
              isLoading={recentIssuesQuery.isLoading}
            />

            {/* Project Health */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
                <div className="space-y-0.5">
                  <CardTitle className="flex items-center gap-2">
                    <FolderKanban
                      className="h-4 w-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span>Project Health</span>
                  </CardTitle>
                  <CardDescription>Progress across active projects</CardDescription>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  nativeButton={false}
                  render={<Link href="/projects" />}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  All
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Button>
              </CardHeader>

              <CardContent className="space-y-2">
                {projectsQuery.isLoading ? (
                  <div className="space-y-2">
                    <Skeleton className="h-12 w-full rounded-md" />
                    <Skeleton className="h-12 w-full rounded-md" />
                  </div>
                ) : projectsQuery.isError ? (
                  <ErrorBanner
                    message="Unable to load projects."
                    onRetry={() => void projectsQuery.refetch()}
                  />
                ) : projects.length === 0 ? (
                  <EmptyState
                    compact
                    title="No projects yet"
                    description={
                      canManageProjects
                        ? "Create a project to organize issues."
                        : "Ask an admin to create a project."
                    }
                    action={
                      canManageProjects ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setCreateProjectOpen(true)}
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          New Project
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  projects.slice(0, 5).map((project) => {
                    const done = project.issue_count - project.open_issue_count;
                    const pct =
                      project.issue_count > 0
                        ? Math.round((done / project.issue_count) * 100)
                        : 0;
                    return (
                      <Link
                        key={project.id}
                        href={`/projects/${project.id}`}
                        className="block space-y-1.5 rounded-md border border-border bg-background/50 px-3 py-2.5 transition-colors hover:bg-accent/50"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <Badge
                              variant="outline"
                              className="shrink-0 rounded-md px-1.5 font-mono text-[10px] font-semibold"
                            >
                              {project.key}
                            </Badge>
                            <span className="truncate text-[13px] font-medium text-foreground">
                              {project.name}
                            </span>
                          </div>
                          <span className="shrink-0 text-[11px] font-medium text-muted-foreground tabular-nums">
                            {pct}%
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/10">
                            <div
                              className="h-full rounded-full bg-status-done transition-[width] duration-300"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                            {project.open_issue_count} open / {project.issue_count}
                          </span>
                        </div>
                      </Link>
                    );
                  })
                )}
              </CardContent>
            </Card>

            {/* Knowledge Base & AI Snapshot */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
                <div className="space-y-0.5">
                  <CardTitle className="flex items-center gap-2">
                    <BookOpen
                      className="h-4 w-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span>Knowledge &amp; AI</span>
                  </CardTitle>
                  <CardDescription>
                    {docTruncated
                      ? `Indexing snapshot (latest ${docItems.length} of ${docTotal} docs)`
                      : "Indexed sources powering DevDesk Assistant"}
                  </CardDescription>
                </div>
              </CardHeader>

              <CardContent className="space-y-3">
                {documentsQuery.isLoading ? (
                  <Skeleton className="h-16 w-full rounded-md" />
                ) : documentsQuery.isError ? (
                  <ErrorBanner
                    message="Unable to load Knowledge Base stats."
                    onRetry={() => void documentsQuery.refetch()}
                  />
                ) : (
                  <div className="grid grid-cols-3 divide-x divide-border rounded-md border border-border bg-surface-sunken/50 py-2.5 text-center">
                    <div className="px-2">
                      <p className="text-base font-semibold tabular-nums text-status-done">
                        {docIndexedCount}
                      </p>
                      <p className="text-[11px] text-muted-foreground">Indexed</p>
                    </div>
                    <div className="px-2">
                      <p className="text-base font-semibold tabular-nums text-status-progress">
                        {docInFlightCount}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        In Queue
                      </p>
                    </div>
                    <div className="px-2">
                      <p
                        className={`text-base font-semibold tabular-nums ${
                          docFailedCount > 0
                            ? "text-priority-urgent"
                            : "text-foreground"
                        }`}
                      >
                        {docFailedCount}
                      </p>
                      <p className="text-[11px] text-muted-foreground">Failed</p>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    nativeButton={false}
                    render={<Link href="/knowledge" />}
                    className="flex-1"
                  >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    Knowledge Base
                  </Button>
                  <Button
                    variant="brand"
                    size="sm"
                    nativeButton={false}
                    render={<Link href="/ai-assistant" />}
                    className="flex-1"
                  >
                    <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                    Ask Assistant
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      <ProjectFormDialog
        open={createProjectOpen}
        onOpenChange={setCreateProjectOpen}
      />
      <CreateIssueDialog
        open={createIssueOpen}
        onOpenChange={setCreateIssueOpen}
      />
    </AppShell>
  );
}
