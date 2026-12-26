"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  formatRelativeTime,
  ISSUE_PRIORITY_OPTIONS,
  ISSUE_STATUS_OPTIONS,
  ISSUE_TYPE_OPTIONS,
} from "@/components/issues/issue-constants";
import { getMonogram } from "@/components/layout/navigation-config";
import { AppSelect, type AppSelectOption } from "@/components/ui/app-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { api, ApiRequestError } from "@/lib/api-client";
import { issuesApi } from "@/lib/api/issues";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";
import type {
  Issue,
  IssuePriority,
  IssueStatus,
  IssueType,
  IssueUpdatePayload,
} from "@/types/api";

interface IssuePropertiesPanelProps {
  issue: Issue;
  orgId: string;
  canDelete: boolean;
  onDeleted: () => void;
}

function PropertyRow({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-2 py-1">
      {htmlFor ? (
        <label
          htmlFor={htmlFor}
          className="text-xs font-medium text-muted-foreground"
        >
          {label}
        </label>
      ) : (
        <span className="text-xs font-medium text-muted-foreground">
          {label}
        </span>
      )}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function IssuePropertiesPanel({
  issue,
  orgId,
  canDelete,
  onDeleted,
}: IssuePropertiesPanelProps) {
  const queryClient = useQueryClient();
  const { token } = useAuthStore();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const membersQuery = useQuery({
    queryKey: queryKeys.orgs.members(orgId),
    queryFn: () => api.listMembers(token!, orgId),
    enabled: Boolean(token && orgId),
  });

  const members = useMemo(
    () => membersQuery.data ?? [],
    [membersQuery.data],
  );

  const statusOptions = useMemo<AppSelectOption<IssueStatus>[]>(
    () =>
      ISSUE_STATUS_OPTIONS.map((opt) => ({
        value: opt.value,
        label: opt.label,
        dotColor: opt.dotColor,
      })),
    [],
  );

  const priorityOptions = useMemo<AppSelectOption<IssuePriority>[]>(
    () =>
      ISSUE_PRIORITY_OPTIONS.map((opt) => ({
        value: opt.value,
        label: opt.label,
        icon: opt.icon,
        iconClassName: opt.iconClassName,
      })),
    [],
  );

  const typeOptions = useMemo<AppSelectOption<IssueType>[]>(
    () =>
      ISSUE_TYPE_OPTIONS.map((opt) => ({
        value: opt.value,
        label: opt.label,
        icon: opt.icon,
        iconClassName: opt.iconClassName,
      })),
    [],
  );

  const assigneeOptions = useMemo<AppSelectOption[]>(
    () => [
      { value: "", label: "Unassigned" },
      ...members.map((member) => ({
        value: member.user_id,
        label: member.full_name,
        description: member.email,
        avatarText: getMonogram(member.full_name, "?"),
      })),
    ],
    [members],
  );

  const updateMutation = useMutation({
    mutationKey: ["issue-properties", orgId, issue.id],
    mutationFn: (payload: IssueUpdatePayload) =>
      issuesApi.update(token!, orgId, issue.id, payload),
    onMutate: async (payload) => {
      await queryClient.cancelQueries({
        queryKey: queryKeys.issues.detail(orgId, issue.id),
      });
      const prevDetail = queryClient.getQueryData<Issue>(
        queryKeys.issues.detail(orgId, issue.id),
      );

      if (prevDetail) {
        const nextAssignee =
          "assignee_id" in payload
            ? payload.assignee_id
              ? (() => {
                  const found = members.find(
                    (m) => m.user_id === payload.assignee_id,
                  );
                  return found
                    ? {
                        id: found.user_id,
                        full_name: found.full_name,
                        email: found.email,
                      }
                    : prevDetail.assignee;
                })()
              : null
            : prevDetail.assignee;

        queryClient.setQueryData<Issue>(
          queryKeys.issues.detail(orgId, issue.id),
          {
            ...prevDetail,
            ...(payload.status ? { status: payload.status } : {}),
            ...(payload.priority ? { priority: payload.priority } : {}),
            ...(payload.type ? { type: payload.type } : {}),
            ...(payload.assignee_id !== undefined
              ? { assignee: nextAssignee }
              : {}),
          },
        );
      }

      return { prevDetail };
    },
    onError: (err, _payload, context) => {
      if (context?.prevDetail) {
        queryClient.setQueryData(
          queryKeys.issues.detail(orgId, issue.id),
          context.prevDetail,
        );
      }
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to update issue property",
      );
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.issues.detail(orgId, issue.id),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.issues.root(orgId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.projects.all(orgId),
        }),
      ]);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => issuesApi.remove(token!, orgId, issue.id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.issues.root(orgId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.projects.all(orgId),
        }),
      ]);
      toast.success(`Deleted ${issue.issue_key}`);
      setDeleteOpen(false);
      onDeleted();
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiRequestError ? err.message : "Failed to delete issue",
      );
    },
  });

  return (
    <>
      <Card>
        <CardHeader className="border-b border-border pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Properties
            </CardTitle>
            {updateMutation.isPending ? (
              <Loader2
                className="h-3.5 w-3.5 animate-spin text-muted-foreground"
                aria-label="Saving property"
              />
            ) : null}
          </div>
        </CardHeader>

        <CardContent className="space-y-4 pt-3">
          {/* Single Linear-style interactive row per property (no duplicate badge + select) */}
          <div className="space-y-1">
            <PropertyRow label="Status" htmlFor="prop-status">
              <AppSelect<IssueStatus>
                id="prop-status"
                ariaLabel="Status"
                value={issue.status}
                disabled={updateMutation.isPending}
                options={statusOptions}
                triggerVariant="ghost"
                fullWidth
                onValueChange={(next) => {
                  if (next !== issue.status) {
                    updateMutation.mutate({ status: next });
                  }
                }}
              />
            </PropertyRow>

            <PropertyRow label="Priority" htmlFor="prop-priority">
              <AppSelect<IssuePriority>
                id="prop-priority"
                ariaLabel="Priority"
                value={issue.priority}
                disabled={updateMutation.isPending}
                options={priorityOptions}
                triggerVariant="ghost"
                fullWidth
                onValueChange={(next) => {
                  if (next !== issue.priority) {
                    updateMutation.mutate({ priority: next });
                  }
                }}
              />
            </PropertyRow>

            <PropertyRow label="Type" htmlFor="prop-type">
              <AppSelect<IssueType>
                id="prop-type"
                ariaLabel="Type"
                value={issue.type}
                disabled={updateMutation.isPending}
                options={typeOptions}
                triggerVariant="ghost"
                fullWidth
                onValueChange={(next) => {
                  if (next !== issue.type) {
                    updateMutation.mutate({ type: next });
                  }
                }}
              />
            </PropertyRow>

            <PropertyRow label="Assignee" htmlFor="prop-assignee">
              <AppSelect
                id="prop-assignee"
                ariaLabel="Assignee"
                value={issue.assignee?.id ?? ""}
                disabled={membersQuery.isLoading || updateMutation.isPending}
                options={assigneeOptions}
                triggerVariant="ghost"
                align="end"
                fullWidth
                onValueChange={(next) => {
                  const normalized = next || null;
                  if (normalized !== (issue.assignee?.id ?? null)) {
                    updateMutation.mutate({ assignee_id: normalized });
                  }
                }}
              />
            </PropertyRow>
          </div>

          <Separator />

          <dl className="space-y-2.5 text-xs">
            <PropertyRow label="Project">
              <Link href={`/projects/${issue.project.id}`} className="inline-block max-w-full">
                <Badge
                  variant="outline"
                  className="max-w-full truncate rounded-md px-1.5 font-mono text-[11px] hover:bg-accent"
                >
                  {issue.project.key} — {issue.project.name}
                </Badge>
              </Link>
            </PropertyRow>

            <PropertyRow label="Reporter">
              {issue.reporter ? (
                <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border bg-secondary font-mono text-[9px] font-semibold text-secondary-foreground">
                    {getMonogram(issue.reporter.full_name, "?")}
                  </span>
                  <span className="truncate">{issue.reporter.full_name}</span>
                </span>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </PropertyRow>

            <PropertyRow label="Created">
              <span
                title={new Date(issue.created_at).toLocaleString()}
                className="text-muted-foreground tabular-nums"
              >
                {formatRelativeTime(issue.created_at)}
              </span>
            </PropertyRow>

            <PropertyRow label="Updated">
              <span
                title={new Date(issue.updated_at).toLocaleString()}
                className="text-muted-foreground tabular-nums"
              >
                {formatRelativeTime(issue.updated_at)}
              </span>
            </PropertyRow>
          </dl>

          {canDelete ? (
            <>
              <Separator />
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setDeleteOpen(true)}
                className="w-full"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Delete issue
              </Button>
            </>
          ) : null}
        </CardContent>
      </Card>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete {issue.issue_key}?</DialogTitle>
            <DialogDescription>
              This permanently deletes &ldquo;{issue.title}&rdquo; and all of
              its comments. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deleteMutation.isPending}
              onClick={() => setDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete issue"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
