"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  ISSUE_PRIORITY_OPTIONS,
  ISSUE_STATUS_OPTIONS,
  ISSUE_TYPE_OPTIONS,
} from "@/components/issues/issue-constants";
import { IssueTypeBadge } from "@/components/issues/issue-type-badge";
import { PriorityIndicator } from "@/components/issues/priority-indicator";
import { StatusBadge } from "@/components/issues/status-badge";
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
import { Label } from "@/components/ui/label";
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

  const members = membersQuery.data ?? [];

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
          queryKey: queryKeys.projects.detail(orgId, issue.project_id),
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
          queryKey: queryKeys.projects.detail(orgId, issue.project_id),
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
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">Properties</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="prop-status" className="text-xs text-muted-foreground">
                Status
              </Label>
              <StatusBadge status={issue.status} />
            </div>
            <select
              id="prop-status"
              value={issue.status}
              disabled={updateMutation.isPending}
              onChange={(e) =>
                updateMutation.mutate({
                  status: e.target.value as IssueStatus,
                })
              }
              className="flex h-8 w-full rounded-md border bg-background px-2.5 text-xs focus:ring-1 focus:ring-ring focus:outline-none disabled:opacity-50"
            >
              {ISSUE_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="prop-priority" className="text-xs text-muted-foreground">
                Priority
              </Label>
              <PriorityIndicator priority={issue.priority} />
            </div>
            <select
              id="prop-priority"
              value={issue.priority}
              disabled={updateMutation.isPending}
              onChange={(e) =>
                updateMutation.mutate({
                  priority: e.target.value as IssuePriority,
                })
              }
              className="flex h-8 w-full rounded-md border bg-background px-2.5 text-xs focus:ring-1 focus:ring-ring focus:outline-none disabled:opacity-50"
            >
              {ISSUE_PRIORITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="prop-type" className="text-xs text-muted-foreground">
                Type
              </Label>
              <IssueTypeBadge type={issue.type} />
            </div>
            <select
              id="prop-type"
              value={issue.type}
              disabled={updateMutation.isPending}
              onChange={(e) =>
                updateMutation.mutate({
                  type: e.target.value as IssueType,
                })
              }
              className="flex h-8 w-full rounded-md border bg-background px-2.5 text-xs focus:ring-1 focus:ring-ring focus:outline-none disabled:opacity-50"
            >
              {ISSUE_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prop-assignee" className="text-xs text-muted-foreground">
              Assignee
            </Label>
            <select
              id="prop-assignee"
              value={issue.assignee?.id ?? ""}
              disabled={membersQuery.isLoading || updateMutation.isPending}
              onChange={(e) =>
                updateMutation.mutate({
                  assignee_id: e.target.value || null,
                })
              }
              className="flex h-8 w-full rounded-md border bg-background px-2.5 text-xs focus:ring-1 focus:ring-ring focus:outline-none disabled:opacity-50"
            >
              <option value="">Unassigned</option>
              {members.map((member) => (
                <option key={member.user_id} value={member.user_id}>
                  {member.full_name}
                </option>
              ))}
            </select>
          </div>

          <Separator />

          <dl className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Project</dt>
              <dd>
                <Link href={`/projects/${issue.project.id}`}>
                  <Badge variant="outline" className="font-mono text-[11px] hover:bg-accent">
                    {issue.project.key} — {issue.project.name}
                  </Badge>
                </Link>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Reporter</dt>
              <dd className="font-medium">
                {issue.reporter ? issue.reporter.full_name : "—"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Created</dt>
              <dd className="text-muted-foreground tabular-nums">
                {new Date(issue.created_at).toLocaleString()}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Updated</dt>
              <dd className="text-muted-foreground tabular-nums">
                {new Date(issue.updated_at).toLocaleString()}
              </dd>
            </div>
          </dl>

          {canDelete ? (
            <>
              <Separator />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDeleteOpen(true)}
                className="w-full border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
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
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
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
