"use client";

import { useEffect, useMemo } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import {
  ISSUE_PRIORITY_OPTIONS,
  ISSUE_STATUS_OPTIONS,
  ISSUE_TYPE_OPTIONS,
} from "@/components/issues/issue-constants";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiRequestError } from "@/lib/api-client";
import { issuesApi } from "@/lib/api/issues";
import { projectsApi } from "@/lib/api/projects";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";
import type { Issue, IssueStatus } from "@/types/api";

const createIssueSchema = z.object({
  project_id: z.string().min(1, "Select a project"),
  title: z
    .string()
    .trim()
    .min(2, "Title must be at least 2 characters")
    .max(500, "Title must be under 500 characters"),
  description: z
    .string()
    .max(20000, "Description must be under 20,000 characters")
    .optional(),
  type: z.enum(["task", "bug"]),
  status: z.enum(["todo", "in_progress", "in_review", "done"]),
  priority: z.enum(["low", "medium", "high", "urgent"]),
  assignee_id: z.string().optional(),
});

type CreateIssueFormValues = z.infer<typeof createIssueSchema>;

interface CreateIssueDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultProjectId?: string;
  defaultStatus?: IssueStatus;
  onCreated?: (issue: Issue) => void;
}

export function CreateIssueDialog({
  open,
  onOpenChange,
  defaultProjectId,
  defaultStatus = "todo",
  onCreated,
}: CreateIssueDialogProps) {
  const queryClient = useQueryClient();
  const { token, user, activeOrgId } = useAuthStore();
  const orgId = activeOrgId ?? user?.organizations[0]?.id;

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects.all(orgId),
    queryFn: () => projectsApi.list(token!, orgId!),
    enabled: Boolean(open && token && orgId),
  });

  const membersQuery = useQuery({
    queryKey: queryKeys.orgs.members(orgId),
    queryFn: () => api.listMembers(token!, orgId!),
    enabled: Boolean(open && token && orgId),
  });

  const projects = useMemo(
    () => projectsQuery.data ?? [],
    [projectsQuery.data],
  );
  const members = membersQuery.data ?? [];
  const firstProjectId = projects[0]?.id ?? "";

  const {
    register,
    handleSubmit,
    reset,
    getValues,
    setValue,
    formState: { errors },
  } = useForm<CreateIssueFormValues>({
    resolver: zodResolver(createIssueSchema),
    defaultValues: {
      project_id: defaultProjectId ?? "",
      title: "",
      description: "",
      type: "task",
      status: defaultStatus,
      priority: "medium",
      assignee_id: "",
    },
  });

  useEffect(() => {
    if (!open) return;
    reset({
      project_id: defaultProjectId ?? firstProjectId,
      title: "",
      description: "",
      type: "task",
      status: defaultStatus,
      priority: "medium",
      assignee_id: "",
    });
    // Reset only when opening or when defaults change; firstProjectId backfill runs separately.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultProjectId, defaultStatus, reset]);

  useEffect(() => {
    if (open && !defaultProjectId && firstProjectId && !getValues("project_id")) {
      setValue("project_id", firstProjectId);
    }
  }, [open, defaultProjectId, firstProjectId, getValues, setValue]);

  const createMutation = useMutation({
    mutationFn: (values: CreateIssueFormValues) =>
      issuesApi.create(token!, orgId!, values.project_id, {
        title: values.title,
        description: values.description?.trim() || null,
        type: values.type,
        status: values.status,
        priority: values.priority,
        assignee_id: values.assignee_id || null,
      }),
    onSuccess: async (created) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.issues.root(orgId) }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.projects.all(orgId),
        }),
      ]);
      toast.success(`Created ${created.issue_key}`);
      onOpenChange(false);
      onCreated?.(created);
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to create issue",
      );
    },
  });

  const isLoadingContext = projectsQuery.isLoading || membersQuery.isLoading;
  const noProjects = !projectsQuery.isLoading && projects.length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New Issue</DialogTitle>
          <DialogDescription>
            Create a task or bug report inside your active workspace.
          </DialogDescription>
        </DialogHeader>

        {noProjects ? (
          <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            No projects exist in this workspace yet. Create a project first
            before adding issues.
          </div>
        ) : (
          <form
            onSubmit={handleSubmit((values) => createMutation.mutate(values))}
            className="space-y-4"
            noValidate
          >
            {!defaultProjectId ? (
              <div className="space-y-1.5">
                <Label htmlFor="issue-project">Project</Label>
                <select
                  id="issue-project"
                  disabled={isLoadingContext || createMutation.isPending}
                  {...register("project_id")}
                  className="flex h-9 w-full rounded-md border bg-background px-3 text-sm focus:ring-1 focus:ring-ring focus:outline-none disabled:opacity-50"
                >
                  <option value="">Select a project...</option>
                  {projects.map((proj) => (
                    <option key={proj.id} value={proj.id}>
                      {proj.key} — {proj.name}
                    </option>
                  ))}
                </select>
                {errors.project_id ? (
                  <p className="text-xs text-destructive">
                    {errors.project_id.message}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="issue-title">Title</Label>
              <Input
                id="issue-title"
                placeholder="e.g. Fix JWT refresh race condition on concurrent requests"
                disabled={createMutation.isPending}
                {...register("title")}
              />
              {errors.title ? (
                <p className="text-xs text-destructive">
                  {errors.title.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="issue-description">Description</Label>
              <Textarea
                id="issue-description"
                rows={4}
                placeholder="Add steps to reproduce, acceptance criteria, or technical context..."
                disabled={createMutation.isPending}
                {...register("description")}
              />
              {errors.description ? (
                <p className="text-xs text-destructive">
                  {errors.description.message}
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="issue-type">Type</Label>
                <select
                  id="issue-type"
                  disabled={createMutation.isPending}
                  {...register("type")}
                  className="flex h-9 w-full rounded-md border bg-background px-3 text-sm focus:ring-1 focus:ring-ring focus:outline-none"
                >
                  {ISSUE_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="issue-priority">Priority</Label>
                <select
                  id="issue-priority"
                  disabled={createMutation.isPending}
                  {...register("priority")}
                  className="flex h-9 w-full rounded-md border bg-background px-3 text-sm focus:ring-1 focus:ring-ring focus:outline-none"
                >
                  {ISSUE_PRIORITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="issue-status">Status</Label>
                <select
                  id="issue-status"
                  disabled={createMutation.isPending}
                  {...register("status")}
                  className="flex h-9 w-full rounded-md border bg-background px-3 text-sm focus:ring-1 focus:ring-ring focus:outline-none"
                >
                  {ISSUE_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="issue-assignee">Assignee</Label>
                <select
                  id="issue-assignee"
                  disabled={isLoadingContext || createMutation.isPending}
                  {...register("assignee_id")}
                  className="flex h-9 w-full rounded-md border bg-background px-3 text-sm focus:ring-1 focus:ring-ring focus:outline-none disabled:opacity-50"
                >
                  <option value="">Unassigned</option>
                  {members.map((member) => (
                    <option key={member.user_id} value={member.user_id}>
                      {member.full_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={createMutation.isPending}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isLoadingContext || createMutation.isPending}
              >
                {createMutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Creating...
                  </>
                ) : (
                  "Create issue"
                )}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
