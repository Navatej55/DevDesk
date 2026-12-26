"use client";

import { useEffect, useMemo } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import {
  ISSUE_PRIORITY_OPTIONS,
  ISSUE_STATUS_OPTIONS,
  ISSUE_TYPE_OPTIONS,
} from "@/components/issues/issue-constants";
import { AppSelect, type AppSelectOption } from "@/components/ui/app-select";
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
  const members = useMemo(
    () => membersQuery.data ?? [],
    [membersQuery.data],
  );
  const firstProjectId = projects[0]?.id ?? "";

  const projectOptions = useMemo<AppSelectOption[]>(
    () =>
      projects.map((proj) => ({
        value: proj.id,
        label: `${proj.key} — ${proj.name}`,
      })),
    [projects],
  );

  const typeOptions = useMemo<AppSelectOption<"task" | "bug">[]>(
    () =>
      ISSUE_TYPE_OPTIONS.map((opt) => ({
        value: opt.value,
        label: opt.label,
        icon: opt.icon,
        iconClassName: opt.iconClassName,
      })),
    [],
  );

  const priorityOptions = useMemo<
    AppSelectOption<"low" | "medium" | "high" | "urgent">[]
  >(
    () =>
      ISSUE_PRIORITY_OPTIONS.map((opt) => ({
        value: opt.value,
        label: opt.label,
        icon: opt.icon,
        iconClassName: opt.iconClassName,
      })),
    [],
  );

  const statusOptions = useMemo<
    AppSelectOption<"todo" | "in_progress" | "in_review" | "done">[]
  >(
    () =>
      ISSUE_STATUS_OPTIONS.map((opt) => ({
        value: opt.value,
        label: opt.label,
        dotColor: opt.dotColor,
      })),
    [],
  );

  const assigneeOptions = useMemo<AppSelectOption[]>(
    () => [
      { value: "", label: "Unassigned" },
      ...members.map((member) => ({
        value: member.user_id,
        label: member.full_name,
      })),
    ],
    [members],
  );

  const {
    control,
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
          <div className="rounded-lg border border-dashed border-border p-4 text-[13px] text-muted-foreground">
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
                <Controller
                  control={control}
                  name="project_id"
                  render={({ field }) => (
                    <AppSelect
                      id="issue-project"
                      ariaLabel="Project"
                      placeholder="Select a project..."
                      value={field.value}
                      onValueChange={field.onChange}
                      options={projectOptions}
                      disabled={isLoadingContext || createMutation.isPending}
                      invalid={Boolean(errors.project_id)}
                      size="md"
                      fullWidth
                      modal
                    />
                  )}
                />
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
                aria-invalid={Boolean(errors.title)}
                className="h-9"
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
                <Controller
                  control={control}
                  name="type"
                  render={({ field }) => (
                    <AppSelect
                      id="issue-type"
                      ariaLabel="Type"
                      value={field.value}
                      onValueChange={field.onChange}
                      options={typeOptions}
                      disabled={createMutation.isPending}
                      size="md"
                      fullWidth
                      modal
                    />
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="issue-priority">Priority</Label>
                <Controller
                  control={control}
                  name="priority"
                  render={({ field }) => (
                    <AppSelect
                      id="issue-priority"
                      ariaLabel="Priority"
                      value={field.value}
                      onValueChange={field.onChange}
                      options={priorityOptions}
                      disabled={createMutation.isPending}
                      size="md"
                      fullWidth
                      modal
                    />
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="issue-status">Status</Label>
                <Controller
                  control={control}
                  name="status"
                  render={({ field }) => (
                    <AppSelect
                      id="issue-status"
                      ariaLabel="Status"
                      value={field.value}
                      onValueChange={field.onChange}
                      options={statusOptions}
                      disabled={createMutation.isPending}
                      size="md"
                      fullWidth
                      modal
                    />
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="issue-assignee">Assignee</Label>
                <Controller
                  control={control}
                  name="assignee_id"
                  render={({ field }) => (
                    <AppSelect
                      id="issue-assignee"
                      ariaLabel="Assignee"
                      value={field.value ?? ""}
                      onValueChange={field.onChange}
                      options={assigneeOptions}
                      disabled={isLoadingContext || createMutation.isPending}
                      size="md"
                      fullWidth
                      modal
                    />
                  )}
                />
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
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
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
