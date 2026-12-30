"use client";

import { useId, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import {
  buildFilterQueryString,
  loadSavedIssueFilters,
} from "@/components/issues/issue-filter-storage";
import { getMonogram } from "@/components/layout/navigation-config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiRequestError } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";

const createOrgSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Workspace name must be at least 2 characters")
    .max(120, "Workspace name must be under 120 characters"),
});

type CreateOrgFormValues = z.infer<typeof createOrgSchema>;

export function WorkspaceSwitcher() {
  const uid = useId();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { token, user, activeOrgId, setActiveOrgId } = useAuthStore();
  const [dialogOpen, setDialogOpen] = useState(false);

  const organizations = user?.organizations ?? [];
  const activeOrg =
    organizations.find((org) => org.id === activeOrgId) ?? organizations[0];

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateOrgFormValues>({
    resolver: zodResolver(createOrgSchema),
    defaultValues: { name: "" },
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateOrgFormValues) =>
      api.createOrganization(token!, values),
    onSuccess: async (newOrg) => {
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      setActiveOrgId(newOrg.id);
      toast.success(`Workspace "${newOrg.name}" created`);
      reset();
      setDialogOpen(false);
    },
    onError: (err) => {
      const message =
        err instanceof ApiRequestError
          ? err.message
          : "Failed to create workspace";
      toast.error(message);
    },
  });

  const onSubmit = (values: CreateOrgFormValues) => {
    if (!token) return;
    createMutation.mutate(values);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              aria-label={`Switch workspace (current: ${activeOrg?.name ?? "none"})`}
              className="h-11 w-full justify-between px-2 text-left font-normal"
            />
          }
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-brand-border bg-brand-soft font-mono text-[11px] font-semibold text-brand">
              {getMonogram(activeOrg?.name, "WS")}
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[13px] font-medium text-foreground">
                {activeOrg?.name ?? "Select workspace"}
              </span>
              {activeOrg?.role ? (
                <span className="block truncate text-[11px] capitalize text-muted-foreground">
                  {activeOrg.role} workspace
                </span>
              ) : null}
            </span>
          </span>
          <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>

        <DropdownMenuContent className="w-60" align="start">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
            {organizations.map((org) => {
              const isSelected = org.id === activeOrg?.id;
              return (
                <DropdownMenuItem
                  key={org.id}
                  onClick={() => {
                    if (org.id !== activeOrg?.id) {
                      if (pathname === "/issues" || pathname === "/issues/my") {
                        const saved = loadSavedIssueFilters(org.id);
                        const qs = saved
                          ? buildFilterQueryString(saved, {
                              includeAssignee: pathname === "/issues",
                            })
                          : "";
                        const nextUrl = qs ? `${pathname}?${qs}` : pathname;
                        if (typeof window !== "undefined") {
                          window.history.replaceState(null, "", nextUrl);
                        } else {
                          router.replace(nextUrl, { scroll: false });
                        }
                      }
                      setActiveOrgId(org.id);
                      toast.success(`Switched to ${org.name}`);
                    }
                  }}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-border bg-surface-sunken font-mono text-[10px] font-semibold text-foreground">
                      {getMonogram(org.name, "WS")}
                    </span>
                    <span className="truncate">{org.name}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <Badge
                      variant="secondary"
                      className="h-4 px-1.5 text-[10px] capitalize"
                    >
                      {org.role}
                    </Badge>
                    <Check
                      className={`h-3.5 w-3.5 text-brand ${
                        isSelected ? "opacity-100" : "opacity-0"
                      }`}
                    />
                  </span>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>

          <DropdownMenuSeparator />

          <DropdownMenuItem onClick={() => setDialogOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            <span>Create workspace</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create Workspace</DialogTitle>
            <DialogDescription>
              Each workspace isolates projects, issues, and technical
              documentation for your team.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor={`${uid}-workspace-name`}>Workspace name</Label>
              <Input
                id={`${uid}-workspace-name`}
                placeholder="e.g. Platform Engineering"
                {...register("name")}
              />
              {errors.name ? (
                <p className="text-xs text-priority-urgent">
                  {errors.name.message}
                </p>
              ) : null}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={createMutation.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Creating..." : "Create workspace"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

