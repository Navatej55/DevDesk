"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Layers, Loader2, Plus } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { PendingInvitations } from "@/components/dashboard/pending-invitations";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiRequestError } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";

const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Workspace name must be at least 2 characters")
    .max(120, "Workspace name must be under 120 characters"),
});

type CreateWorkspaceValues = z.infer<typeof createWorkspaceSchema>;

export function EmptyWorkspaceGate() {
  const queryClient = useQueryClient();
  const { token, user, setActiveOrgId } = useAuthStore();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateWorkspaceValues>({
    resolver: zodResolver(createWorkspaceSchema),
    defaultValues: { name: "" },
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateWorkspaceValues) =>
      api.createOrganization(token!, values),
    onSuccess: async (newOrg) => {
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      setActiveOrgId(newOrg.id);
      reset();
      toast.success(`Workspace "${newOrg.name}" created`);
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to create workspace",
      );
    },
  });

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 py-8">
      <div className="space-y-2 text-center">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border bg-card">
          <Layers className="h-5 w-5 text-muted-foreground" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Welcome to DevDesk, {user?.full_name.split(" ")[0] ?? "there"}
        </h1>
        <p className="text-sm text-muted-foreground">
          You don&apos;t belong to any workspace yet. Accept a pending
          invitation below or create a new workspace to get started.
        </p>
      </div>

      <PendingInvitations />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Create a new workspace</CardTitle>
          <CardDescription>
            Workspaces isolate your team&apos;s projects, issues, and
            knowledge base documents.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleSubmit((values) => createMutation.mutate(values))}
            className="space-y-4"
            noValidate
          >
            <div className="space-y-1.5">
              <Label htmlFor="empty-workspace-name">Workspace name</Label>
              <Input
                id="empty-workspace-name"
                placeholder="e.g. Acme Engineering"
                {...register("name")}
              />
              {errors.name ? (
                <p className="text-xs text-destructive">
                  {errors.name.message}
                </p>
              ) : null}
            </div>

            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={createMutation.isPending}
            >
              {createMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Creating workspace...
                </>
              ) : (
                <>
                  <Plus className="mr-2 h-4 w-4" />
                  Create workspace
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
