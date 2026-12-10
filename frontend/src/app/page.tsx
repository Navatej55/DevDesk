"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  CheckCircle2,
  CircleDot,
  FolderKanban,
  Plus,
  UserCheck,
} from "lucide-react";

import { EmptyWorkspaceGate } from "@/components/dashboard/empty-workspace-gate";
import { IssueDistributionCard } from "@/components/dashboard/issue-distribution-card";
import { PendingInvitations } from "@/components/dashboard/pending-invitations";
import { SystemStatus } from "@/components/dashboard/system-status";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { PriorityIndicator } from "@/components/issues/priority-indicator";
import { StatusBadge } from "@/components/issues/status-badge";
import { AppShell } from "@/components/layout/app-shell";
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
import { issuesApi } from "@/lib/api/issues";
import { projectsApi } from "@/lib/api/projects";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";

export default function DashboardPage() {
  const { token, user, activeOrgId } = useAuthStore();

  const organizations = user?.organizations ?? [];
  const activeOrg =
    organizations.find((o) => o.id === activeOrgId) ?? organizations[0];
  const orgId = activeOrg?.id;
  const canManageProjects =
    activeOrg?.role === "owner" || activeOrg?.role === "admin";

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

  const recentIssuesQuery = useQuery({
    queryKey: queryKeys.issues.list(orgId, {
      limit: 100,
      offset: 0,
      sort_by: "updated_at",
      sort_order: "desc",
    }),
    queryFn: () =>
      issuesApi.list(token!, orgId!, {
        limit: 100,
        offset: 0,
        sort_by: "updated_at",
        sort_order: "desc",
      }),
    enabled: Boolean(token && orgId),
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
  const assignedToMeOpen = stats?.assigned_to_me_open ?? 0;

  const allFetchedIssues = recentIssuesQuery.data?.items ?? [];
  const recentIssues = allFetchedIssues.slice(0, 6);

  return (
    <AppShell breadcrumb="Dashboard">
      <div className="space-y-6">
        <PageHeader
          title="Dashboard"
          description={
            activeOrg
              ? `${activeOrg.name} (/${activeOrg.slug}) · Workspace overview`
              : "Overview of your engineering workspace"
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {canManageProjects ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCreateProjectOpen(true)}
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  New Project
                </Button>
              ) : null}
              <Button size="sm" onClick={() => setCreateIssueOpen(true)}>
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                New Issue
              </Button>
            </div>
          }
        />

        <PendingInvitations />

        {/* Overview Metrics */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Total Projects
              </CardTitle>
              <FolderKanban className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {projectsQuery.isLoading ? (
                <Skeleton className="h-7 w-12" />
              ) : (
                <p className="text-2xl font-semibold tabular-nums">
                  {projects.length}
                </p>
              )}
              <Link
                href="/projects"
                className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                View directory
                <ArrowRight className="h-3 w-3" />
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Open Issues
              </CardTitle>
              <CircleDot className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {statsQuery.isLoading ? (
                <Skeleton className="h-7 w-12" />
              ) : (
                <p className="text-2xl font-semibold tabular-nums">
                  {openIssues}
                </p>
              )}
              <Link
                href="/issues"
                className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                {totalIssues} total workspace issues
                <ArrowRight className="h-3 w-3" />
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Completed Issues
              </CardTitle>
              <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {statsQuery.isLoading ? (
                <Skeleton className="h-7 w-12" />
              ) : (
                <p className="text-2xl font-semibold tabular-nums">
                  {completedIssues}
                </p>
              )}
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {totalIssues > 0
                  ? `${Math.round((completedIssues / totalIssues) * 100)}% of tracked issues`
                  : "No issues tracked yet"}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Assigned to Me
              </CardTitle>
              <UserCheck className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {statsQuery.isLoading ? (
                <Skeleton className="h-7 w-12" />
              ) : (
                <p className="text-2xl font-semibold tabular-nums">
                  {assignedToMeOpen}
                </p>
              )}
              <Link
                href="/issues/my"
                className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                Open My Issues
                <ArrowRight className="h-3 w-3" />
              </Link>
            </CardContent>
          </Card>
        </div>

        {/* Status & Priority Distributions */}
        <IssueDistributionCard
          issues={allFetchedIssues}
          totalCount={recentIssuesQuery.data?.total ?? 0}
          isLoading={recentIssuesQuery.isLoading}
        />

        {/* Project Summaries + Recently Updated Issues */}
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <div>
                <CardTitle className="text-base">Projects</CardTitle>
                <CardDescription>
                  Issue load across active projects
                </CardDescription>
              </div>
              <Button
                variant="ghost"
                size="sm"
                nativeButton={false}
                render={<Link href="/projects" />}
                className="text-xs"
              >
                All projects
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {projectsQuery.isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : projectsQuery.isError ? (
                <p className="text-sm text-destructive">
                  Unable to load projects.
                </p>
              ) : projects.length === 0 ? (
                <div className="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
                  No projects in {activeOrg?.name} yet.
                </div>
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
                      className="flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 transition-colors hover:bg-muted/30"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant="outline"
                            className="font-mono text-[11px]"
                          >
                            {project.key}
                          </Badge>
                          <span className="truncate text-sm font-medium">
                            {project.name}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground tabular-nums">
                        <span>
                          <strong className="font-medium text-foreground">
                            {project.open_issue_count}
                          </strong>{" "}
                          open / {project.issue_count}
                        </span>
                        <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-muted sm:block">
                          <div
                            className="h-full bg-emerald-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </Link>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <div>
                <CardTitle className="text-base">
                  Recently Updated Issues
                </CardTitle>
                <CardDescription>
                  Latest updated tasks and bug reports
                </CardDescription>
              </div>
              <Button
                variant="ghost"
                size="sm"
                nativeButton={false}
                render={<Link href="/issues" />}
                className="text-xs"
              >
                All issues
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {recentIssuesQuery.isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : recentIssuesQuery.isError ? (
                <p className="text-sm text-destructive">
                  Unable to load recent issues.
                </p>
              ) : recentIssues.length === 0 ? (
                <div className="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
                  No issues created yet. Click &ldquo;New Issue&rdquo; above to
                  create one.
                </div>
              ) : (
                recentIssues.map((issue) => (
                  <Link
                    key={issue.id}
                    href={`/issues/${issue.id}?from=${encodeURIComponent("/")}`}
                    className="flex flex-col justify-between gap-2 rounded-lg border px-3.5 py-2.5 transition-colors hover:bg-muted/30 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {issue.issue_key}
                        </span>
                        <span className="truncate text-sm font-medium">
                          {issue.title}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {issue.project.key} · Updated{" "}
                        {new Date(issue.updated_at).toLocaleString()}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <PriorityIndicator
                        priority={issue.priority}
                        showLabel={false}
                      />
                      <StatusBadge status={issue.status} />
                    </div>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <SystemStatus />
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
