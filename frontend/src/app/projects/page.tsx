"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  FolderKanban,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";

import { EmptyWorkspaceGate } from "@/components/dashboard/empty-workspace-gate";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import {
  DeleteProjectDialog,
  ProjectFormDialog,
} from "@/components/projects/project-dialogs";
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
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { projectsApi } from "@/lib/api/projects";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";
import type { Project } from "@/types/api";

type ProjectSortOption = "newest" | "name" | "open_issues";

export default function ProjectsPage() {
  const { token, user, activeOrgId } = useAuthStore();
  const organizations = user?.organizations ?? [];
  const activeOrg =
    organizations.find((org) => org.id === activeOrgId) ?? organizations[0];
  const orgId = activeOrg?.id;
  const canManageProjects =
    activeOrg?.role === "owner" || activeOrg?.role === "admin";

  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<ProjectSortOption>("newest");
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

  if (user && organizations.length === 0) {
    return (
      <AppShell breadcrumb="Get Started">
        <EmptyWorkspaceGate />
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumb="Projects">
      <div className="space-y-6">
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
                <Plus className="mr-1.5 h-3.5 w-3.5" />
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
                type="search"
                aria-label="Search projects by name or key"
                placeholder="Search by name or key..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 pl-8 text-sm"
              />
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="project-sort" className="text-xs text-muted-foreground">
                Sort
              </label>
              <select
                id="project-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ProjectSortOption)}
                className="h-8 rounded-md border bg-background px-2.5 text-xs focus:ring-1 focus:ring-ring focus:outline-none"
              >
                <option value="newest">Newest first</option>
                <option value="name">Name (A–Z)</option>
                <option value="open_issues">Most open issues</option>
              </select>
            </div>
          </div>
        ) : null}

        {projectsQuery.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-16 w-full rounded-lg" />
            <Skeleton className="h-16 w-full rounded-lg" />
            <Skeleton className="h-16 w-full rounded-lg" />
          </div>
        ) : projectsQuery.isError ? (
          <Card className="border-destructive/40">
            <CardContent className="flex flex-col items-start justify-between gap-3 py-6 sm:flex-row sm:items-center">
              <p className="text-sm text-destructive">
                Unable to load projects. Please check your connection and try
                again.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void projectsQuery.refetch()}
              >
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : (projectsQuery.data?.length ?? 0) === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border bg-muted/50">
                <FolderKanban className="h-5 w-5 text-muted-foreground" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">No projects yet</p>
                <p className="max-w-sm text-xs text-muted-foreground">
                  {canManageProjects
                    ? "Create your first project to start tracking tasks, bugs, and technical workflows."
                    : "Ask a workspace owner or admin to create a project."}
                </p>
              </div>
              {canManageProjects ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingProject(null);
                    setFormOpen(true);
                  }}
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Create project
                </Button>
              ) : null}
            </CardContent>
          </Card>
        ) : filteredProjects.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center gap-2 py-10 text-center">
              <p className="text-sm font-medium">
                No projects match &ldquo;{search}&rdquo;
              </p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSearch("")}
              >
                Clear search
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="overflow-hidden rounded-lg border bg-card">
            <div className="hidden grid-cols-12 border-b bg-muted/40 px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground md:grid">
              <div className="col-span-6">Project</div>
              <div className="col-span-2 text-right">Open</div>
              <div className="col-span-2 text-right">Total</div>
              <div className="col-span-2 text-right">Actions</div>
            </div>

            <div className="divide-y">
              {filteredProjects.map((project) => (
                <div
                  key={project.id}
                  className="grid grid-cols-1 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/30 md:grid-cols-12"
                >
                  <div className="min-w-0 md:col-span-6">
                    <Link
                      href={`/projects/${project.id}`}
                      className="group flex items-center gap-2.5 focus:outline-none"
                    >
                      <Badge
                        variant="outline"
                        className="shrink-0 font-mono text-[11px] font-semibold"
                      >
                        {project.key}
                      </Badge>
                      <span className="truncate text-sm font-medium group-hover:underline">
                        {project.name}
                      </span>
                    </Link>
                    {project.description ? (
                      <p className="mt-1 truncate text-xs text-muted-foreground">
                        {project.description}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between text-xs md:col-span-4 md:grid md:grid-cols-2 md:text-right">
                    <span className="text-muted-foreground md:hidden">
                      Issues
                    </span>
                    <div className="flex items-center gap-3 md:contents">
                      <span className="font-medium tabular-nums">
                        {project.open_issue_count}{" "}
                        <span className="text-muted-foreground md:hidden">
                          open
                        </span>
                      </span>
                      <span className="text-muted-foreground tabular-nums">
                        {project.issue_count}{" "}
                        <span className="md:hidden">total</span>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1.5 md:col-span-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      nativeButton={false}
                      render={<Link href={`/projects/${project.id}`} />}
                      className="h-7 px-2 text-xs"
                    >
                      Open
                    </Button>

                    {canManageProjects ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Actions for ${project.name}`}
                              className="h-7 w-7 text-muted-foreground"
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
                </div>
              ))}
            </div>
          </div>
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
