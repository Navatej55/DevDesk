"use client";

import { useId, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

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
import { ApiRequestError } from "@/lib/api-client";
import { projectsApi } from "@/lib/api/projects";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";
import type { Project } from "@/types/api";

const PROJECT_KEY_REGEX = /^[A-Z][A-Z0-9]{1,15}$/;

const createProjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Project name must be at least 2 characters")
    .max(255, "Project name must be under 255 characters"),
  key: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine(
      (v) => PROJECT_KEY_REGEX.test(v),
      "Key must be 2–16 uppercase alphanumeric characters starting with a letter (e.g. DEV)",
    ),
  description: z
    .string()
    .max(5000, "Description must be under 5,000 characters")
    .optional(),
});

const editProjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Project name must be at least 2 characters")
    .max(255, "Project name must be under 255 characters"),
  description: z
    .string()
    .max(5000, "Description must be under 5,000 characters")
    .optional(),
});

type CreateProjectValues = z.infer<typeof createProjectSchema>;
type EditProjectValues = z.infer<typeof editProjectSchema>;

interface ProjectFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project?: Project | null;
}

export function ProjectFormDialog({
  open,
  onOpenChange,
  project,
}: ProjectFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <ProjectFormDialogBody
          key={project?.id ?? "create"}
          onOpenChange={onOpenChange}
          project={project}
        />
      ) : null}
    </Dialog>
  );
}

function ProjectFormDialogBody({
  onOpenChange,
  project,
}: Omit<ProjectFormDialogProps, "open">) {
  const uid = useId();
  const isEditing = Boolean(project);
  const queryClient = useQueryClient();
  const { token, user, activeOrgId } = useAuthStore();
  const orgId = activeOrgId ?? user?.organizations[0]?.id;
  const [serverError, setServerError] = useState<string | null>(null);

  const createForm = useForm<CreateProjectValues>({
    resolver: zodResolver(createProjectSchema),
    defaultValues: { name: "", key: "", description: "" },
  });

  const editForm = useForm<EditProjectValues>({
    resolver: zodResolver(editProjectSchema),
    defaultValues: {
      name: project?.name ?? "",
      description: project?.description ?? "",
    },
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateProjectValues) =>
      projectsApi.create(token!, orgId!, {
        name: values.name,
        key: values.key,
        description: values.description?.trim() || null,
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.projects.all(orgId),
      });
      toast.success(`Project "${created.name}" (${created.key}) created`);
      onOpenChange(false);
    },
    onError: (err) => {
      setServerError(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to create project",
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: (values: EditProjectValues) =>
      projectsApi.update(token!, orgId!, project!.id, {
        name: values.name,
        description: values.description?.trim() || null,
      }),
    onSuccess: async (updated) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.projects.all(orgId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.issues.root(orgId),
        }),
      ]);
      toast.success(`Updated "${updated.name}"`);
      onOpenChange(false);
    },
    onError: (err) => {
      setServerError(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to update project",
      );
    },
  });

  const isPending = createMutation.isPending || updateMutation.isPending;

  const handleOpenChange = (nextOpen: boolean) => {
    setServerError(null);
    onOpenChange(nextOpen);
  };

  return (
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? `Edit ${project?.key}` : "New Project"}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Update project details. Project keys are permanent identifiers."
              : "Create a project to organize engineering tasks and bugs."}
          </DialogDescription>
        </DialogHeader>

        {serverError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-priority-urgent-border bg-priority-urgent-soft p-3 text-xs text-priority-urgent"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{serverError}</span>
          </div>
        ) : null}

        {isEditing ? (
          <form
            onSubmit={editForm.handleSubmit((values) => {
              setServerError(null);
              updateMutation.mutate(values);
            })}
            className="space-y-4"
            noValidate
          >
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-edit-project-key`}>Project key</Label>
              <Input
                id={`${uid}-edit-project-key`}
                value={project?.key ?? ""}
                disabled
                readOnly
                className="font-mono uppercase"
              />
              <p className="text-[11px] text-muted-foreground">
                Project keys cannot be modified after creation.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-edit-project-name`}>Project name</Label>
              <Input
                id={`${uid}-edit-project-name`}
                disabled={isPending}
                {...editForm.register("name")}
              />
              {editForm.formState.errors.name ? (
                <p className="text-xs text-destructive">
                  {editForm.formState.errors.name.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-edit-project-description`}>Description</Label>
              <Textarea
                id={`${uid}-edit-project-description`}
                rows={3}
                disabled={isPending}
                placeholder="Optional summary of scope or ownership..."
                {...editForm.register("description")}
              />
              {editForm.formState.errors.description ? (
                <p className="text-xs text-destructive">
                  {editForm.formState.errors.description.message}
                </p>
              ) : null}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => handleOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  "Save changes"
                )}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <form
            onSubmit={createForm.handleSubmit((values) => {
              setServerError(null);
              createMutation.mutate(values);
            })}
            className="space-y-4"
            noValidate
          >
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-create-project-name`}>Project name</Label>
              <Input
                id={`${uid}-create-project-name`}
                placeholder="e.g. Core Platform"
                disabled={isPending}
                {...createForm.register("name")}
              />
              {createForm.formState.errors.name ? (
                <p className="text-xs text-destructive">
                  {createForm.formState.errors.name.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-create-project-key`}>Project key</Label>
              <Input
                id={`${uid}-create-project-key`}
                placeholder="e.g. DEV"
                maxLength={16}
                disabled={isPending}
                className="font-mono uppercase"
                {...createForm.register("key", {
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                    e.target.value = e.target.value.toUpperCase();
                  },
                })}
              />
              <p className="text-[11px] text-muted-foreground">
                Used as issue prefix (e.g. DEV-1). Cannot be changed later.
              </p>
              {createForm.formState.errors.key ? (
                <p className="text-xs text-destructive">
                  {createForm.formState.errors.key.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-create-project-description`}>Description</Label>
              <Textarea
                id={`${uid}-create-project-description`}
                rows={3}
                disabled={isPending}
                placeholder="Optional project overview..."
                {...createForm.register("description")}
              />
              {createForm.formState.errors.description ? (
                <p className="text-xs text-destructive">
                  {createForm.formState.errors.description.message}
                </p>
              ) : null}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => handleOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Creating...
                  </>
                ) : (
                  "Create project"
                )}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
  );
}

interface DeleteProjectDialogProps {
  project: Project | null;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
}

export function DeleteProjectDialog({
  project,
  onOpenChange,
  onDeleted,
}: DeleteProjectDialogProps) {
  const queryClient = useQueryClient();
  const { token, user, activeOrgId } = useAuthStore();
  const orgId = activeOrgId ?? user?.organizations[0]?.id;
  const [serverError, setServerError] = useState<string | null>(null);

  const deleteMutation = useMutation({
    mutationFn: () => projectsApi.remove(token!, orgId!, project!.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.projects.all(orgId),
      });
      toast.success(`Deleted project "${project?.name}"`);
      onOpenChange(false);
      onDeleted?.();
    },
    onError: (err) => {
      const message =
        err instanceof ApiRequestError
          ? err.message
          : "Failed to delete project";
      setServerError(message);
      toast.error(message);
    },
  });

  return (
    <Dialog
      open={Boolean(project)}
      onOpenChange={(open) => {
        if (!open) setServerError(null);
        onOpenChange(open);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            Delete &ldquo;{project?.name}&rdquo; ({project?.key})?
          </DialogTitle>
          <DialogDescription>
            Projects can only be deleted when they have zero issues. This action
            cannot be undone.
          </DialogDescription>
        </DialogHeader>

        {serverError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-priority-urgent-border bg-priority-urgent-soft p-3 text-xs text-priority-urgent"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{serverError}</span>
          </div>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={deleteMutation.isPending}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={deleteMutation.isPending}
            onClick={() => {
              setServerError(null);
              deleteMutation.mutate();
            }}
          >
            {deleteMutation.isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Deleting...
              </>
            ) : (
              "Delete project"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
