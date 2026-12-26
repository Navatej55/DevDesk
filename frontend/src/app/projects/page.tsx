"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  FolderKanban,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";

import { EmptyWorkspaceGate } from "@/components/dashboard/empty-workspace-gate";
import { formatShortDate } from "@/components/issues/issue-constants";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { ProjectDirectoryRowsSkeleton } from "@/components/layout/route-loading-skeleton";
import {
  DeleteProjectDialog,
  ProjectFormDialog,
} from "@/components/projects/project-dialogs";
import { AppSelect } from "@/components/ui/app-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTableShell, PaginationBar } from "@/components/ui/data-table-shell";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorBanner } from "@/components/ui/state-blocks";
import { projectsApi } from "@/lib/api/projects";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";
import type { Project } from "@/types/api";

type ProjectSortOption = "newest" | "name" | "open_issues";

const PROJECTS_PAGE_SIZE = 20;

const PROJECT_SORT_OPTIONS: ReadonlyArray<{
  value: ProjectSortOption;
  label: string;
}> = [
  { value: "newest", label: "Newest first" },
  { value: "name", label: "Name (A–Z)" },
  { value: "open_issues", label: "Most open issues" },
];

export default function ProjectsPage() {
  const uid = useId();
  const { token, user, activeOrgId } = useAuthStore();
  const organizations = user?.organizations ?? [];
  const activeOrg =
    organizations.find((org) => org.id === activeOrgId) ?? organizations[0];
  const orgId = activeOrg?.id;
  const canManageProjects =
    activeOrg?.role === "owner" || activeOrg?.role === "admin";

  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<ProjectSortOption>("newest");
  const [offset, setOffset] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects.all(orgId),
    queryFn: () => projectsApi.list(token!, orgId!),
    enabled: Boolean(token && orgId),
  });

  const filteredProjects = useMemo(() => {
    const list = projectsQuery.data ?? [];
    const term = search.trim().toLowerCase();
    const filtered = term
      ? list.filter(
          (p) =>
            p.name.toLowerCase().includes(term) ||
            p.key.toLowerCase().includes(term),
        )
      : list;

    return [...filtered].sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "open_issues") {
        return b.open_issue_count - a.open_issue_count;
      }
      return (
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    });
  }, [projectsQuery.data, search, sortBy]);

  const safeOffset =
    offset >= filteredProjects.length ? 0 : offset;
  const visibleProjects = filteredProjects.slice(
    safeOffset,
    safeOffset + PROJECTS_PAGE_SIZE,
  );

  if (user && organizations.length === 0) {
    return (
      <AppShell breadcrumb="Get Started">
        <EmptyWorkspaceGate />
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumb="Projects" contentWidth="wide">
      <div className="space-y-5">
        <PageHeader
          title="Projects"
          description={
            activeOrg
              ? `Engineering projects inside ${activeOrg.name}`
              : "Organization software projects"
          }
          actions={
            canManageProjects ? (
              <Button
                size="sm"
                onClick={() => {
                  setEditingProject(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New Project
              </Button>
            ) : undefined
          }
        />

        {(projectsQuery.data?.length ?? 0) > 0 ? (
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id={`${uid}-search`}
                type="search"
                aria-label="Search projects by name or key"
                placeholder="Search by name or key..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setOffset(0);
                }}
                className="h-8 pl-8 text-[13px]"
              />
            </div>

            <div className="flex items-center gap-2">
              <AppSelect<ProjectSortOption>
                id={`${uid}-sort`}
                ariaLabel="Sort projects"
                prefix="Sort:"
                value={sortBy}
                onValueChange={(next) => {
                  setSortBy(next);
                  setOffset(0);
                }}
                options={PROJECT_SORT_OPTIONS}
                align="end"
              />
            </div>
          </div>
        ) : null}

        {projectsQuery.isLoading ? (
          <ProjectDirectoryRowsSkeleton />
        ) : projectsQuery.isError ? (
          <ErrorBanner
            title="Unable to load projects"
            message="Please check your connection and try again."
            onRetry={() => void projectsQuery.refetch()}
          />
        ) : (projectsQuery.data?.length ?? 0) === 0 ? (
          <EmptyState
            icon={FolderKanban}
            title="No projects yet"
            description={
              canManageProjects
                ? "Create your first project to start tracking tasks, bugs, and technical workflows."
                : "Ask a workspace owner or admin to create a project."
            }
            action={
              canManageProjects ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingProject(null);
                    setFormOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Create project
                </Button>
              ) : undefined
            }
          />
        ) : filteredProjects.length === 0 ? (
          <EmptyState
            compact
            icon={Search}
            title={`No projects match "${search}"`}
            description="Try a different project name or key."
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearch("");
                  setOffset(0);
                }}
              >
                Clear search
              </Button>
            }
          />
        ) : (
          <DataTableShell
            footer={
              <PaginationBar
                total={filteredProjects.length}
                limit={PROJECTS_PAGE_SIZE}
                offset={safeOffset}
                itemLabel={filteredProjects.length === 1 ? "project" : "projects"}
                onPageChange={setOffset}
              />
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-border bg-surface-sunken/55 text-xs font-medium text-muted-foreground">
                    <th className="px-4 py-2.5 font-medium">Project</th>
                    <th className="px-4 py-2.5 font-medium">Progress</th>
                    <th className="px-4 py-2.5 text-right font-medium">Open</th>
                    <th className="px-4 py-2.5 text-right font-medium">Total</th>
                    <th className="hidden px-4 py-2.5 text-right font-medium lg:table-cell">
                      Created
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visibleProjects.map((project) => {
                    const done = project.issue_count - project.open_issue_count;
                    const pct =
                      project.issue_count > 0
                        ? Math.round((done / project.issue_count) * 100)
                        : 0;
                    return (
                      <tr
                        key={project.id}
                        className="group transition-colors hover:bg-accent/40"
                      >
                        <td className="max-w-sm px-4 py-3">
                          <Link
                            href={`/projects/${project.id}`}
                            className="block min-w-0 focus-visible:outline-none"
                          >
                            <div className="flex items-center gap-2.5">
                              <Badge
                                variant="outline"
                                className="shrink-0 rounded-md px-1.5 font-mono text-[11px] font-semibold"
                              >
                                {project.key}
                              </Badge>
                              <span className="truncate font-medium text-foreground group-hover:text-brand group-hover:underline">
                                {project.name}
                              </span>
                            </div>
                            {project.description ? (
                              <p className="mt-1 truncate text-xs text-muted-foreground">
                                {project.description}
                              </p>
                            ) : null}
                          </Link>
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-foreground/10">
                              <div
                                className="h-full rounded-full bg-status-done transition-[width] duration-300"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="text-xs text-muted-foreground tabular-nums">
                              {pct}%
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3 text-right font-medium text-foreground tabular-nums">
                          {project.open_issue_count}
                        </td>

                        <td className="px-4 py-3 text-right text-muted-foreground tabular-nums">
                          {project.issue_count}
                        </td>

                        <td className="hidden px-4 py-3 text-right text-xs text-muted-foreground tabular-nums lg:table-cell">
                          {formatShortDate(project.created_at)}
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              nativeButton={false}
                              render={<Link href={`/projects/${project.id}`} />}
                              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                            >
                              Open
                              <ArrowRight
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                            </Button>

                            {canManageProjects ? (
                              <DropdownMenu>
                                <DropdownMenuTrigger
                                  render={
                                    <Button
                                      variant="ghost"
                                      size="icon-sm"
                                      aria-label={`Actions for ${project.name}`}
                                      className="text-muted-foreground hover:text-foreground"
                                    />
                                  }
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-40">
                                  <DropdownMenuItem
                                    onClick={() => {
                                      setEditingProject(project);
                                      setFormOpen(true);
                                    }}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    <span>Edit project</span>
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    variant="destructive"
                                    onClick={() => setDeletingProject(project)}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Delete project</span>
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </DataTableShell>
        )}
      </div>

      <ProjectFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditingProject(null);
        }}
        project={editingProject}
      />

      <DeleteProjectDialog
        project={deletingProject}
        onOpenChange={(open) => {
          if (!open) setDeletingProject(null);
        }}
      />
    </AppShell>
  );
}
