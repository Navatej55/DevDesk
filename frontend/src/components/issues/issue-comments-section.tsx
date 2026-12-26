"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  MessageSquare,
  Pencil,
  Send,
  Trash2,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { formatRelativeTime } from "@/components/issues/issue-constants";
import { getMonogram } from "@/components/layout/navigation-config";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorBanner } from "@/components/ui/state-blocks";
import { Textarea } from "@/components/ui/textarea";
import { ApiRequestError } from "@/lib/api-client";
import { commentsApi } from "@/lib/api/comments";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";
import type { Comment } from "@/types/api";

const COMMENTS_PAGE_SIZE = 20;

const commentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Comment cannot be empty")
    .max(10000, "Comment must be under 10,000 characters"),
});

type CommentFormValues = z.infer<typeof commentSchema>;

interface IssueCommentsSectionProps {
  orgId: string;
  issueId: string;
  isModerator: boolean;
}

export function IssueCommentsSection({
  orgId,
  issueId,
  isModerator,
}: IssueCommentsSectionProps) {
  const queryClient = useQueryClient();
  const { token, user } = useAuthStore();

  const [offset, setOffset] = useState(0);
  const [editingComment, setEditingComment] = useState<Comment | null>(null);
  const [deletingComment, setDeletingComment] = useState<Comment | null>(null);

  const commentsQuery = useQuery({
    queryKey: queryKeys.comments.list(orgId, issueId, {
      limit: COMMENTS_PAGE_SIZE,
      offset,
    }),
    queryFn: () =>
      commentsApi.list(token!, orgId, issueId, {
        limit: COMMENTS_PAGE_SIZE,
        offset,
      }),
    enabled: Boolean(token && orgId && issueId),
  });

  const composerForm = useForm<CommentFormValues>({
    resolver: zodResolver(commentSchema),
    defaultValues: { body: "" },
  });

  const editForm = useForm<CommentFormValues>({
    resolver: zodResolver(commentSchema),
    defaultValues: { body: "" },
  });

  const invalidateCommentCaches = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["orgs", orgId, "issues", issueId, "comments"],
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.issues.detail(orgId, issueId),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.issues.root(orgId),
      }),
    ]);
  };

  const createMutation = useMutation({
    mutationFn: (values: CommentFormValues) =>
      commentsApi.create(token!, orgId, issueId, { body: values.body }),
    onSuccess: async () => {
      composerForm.reset({ body: "" });
      await invalidateCommentCaches();
      toast.success("Comment posted");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiRequestError ? err.message : "Failed to post comment",
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      commentId,
      body,
    }: {
      commentId: string;
      body: string;
    }) => commentsApi.update(token!, orgId, commentId, { body }),
    onSuccess: async () => {
      setEditingComment(null);
      await invalidateCommentCaches();
      toast.success("Comment updated");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to update comment",
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (commentId: string) =>
      commentsApi.remove(token!, orgId, commentId),
    onSuccess: async () => {
      setDeletingComment(null);
      if (comments.length <= 1 && offset > 0) {
        setOffset((prev) => Math.max(0, prev - COMMENTS_PAGE_SIZE));
      }
      await invalidateCommentCaches();
      toast.success("Comment deleted");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to delete comment",
      );
    },
  });

  const comments = commentsQuery.data?.items ?? [];
  const total = commentsQuery.data?.total ?? 0;

  return (
    <>
      <section aria-label="Activity and comments" className="space-y-5">
        <div className="flex items-center gap-2">
          <MessageSquare
            className="h-4 w-4 text-muted-foreground"
            aria-hidden="true"
          />
          <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
            Activity
          </h2>
          <span className="rounded-full bg-surface-sunken px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
            {total}
          </span>
        </div>

        {commentsQuery.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-20 w-full rounded-lg" />
            <Skeleton className="h-20 w-full rounded-lg" />
          </div>
        ) : commentsQuery.isError ? (
          <ErrorBanner
            message="Unable to load comments."
            onRetry={() => void commentsQuery.refetch()}
          />
        ) : comments.length === 0 ? (
          <EmptyState
            compact
            icon={MessageSquare}
            title="No comments yet"
            description="Share updates, implementation notes, or review feedback below."
          />
        ) : (
          <div className="relative space-y-3 before:absolute before:top-3 before:bottom-3 before:left-3 before:w-px before:bg-border">
            {comments.map((comment) => {
              const isAuthor = comment.author?.id === user?.id;
              const canModify = isAuthor || isModerator;
              const isEdited =
                new Date(comment.updated_at).getTime() -
                  new Date(comment.created_at).getTime() >
                2000;
              const isEditingThis = editingComment?.id === comment.id;

              return (
                <div key={comment.id} className="relative flex gap-3">
                  <span className="relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-secondary font-mono text-[10px] font-semibold text-secondary-foreground ring-4 ring-background">
                    {comment.author
                      ? getMonogram(comment.author.full_name, "?")
                      : "?"}
                  </span>

                  <div className="min-w-0 flex-1 rounded-lg border border-border bg-card p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-medium text-foreground">
                          {comment.author?.full_name ?? "Deleted user"}
                        </span>
                        <span className="text-muted-foreground">·</span>
                        <time
                          dateTime={comment.created_at}
                          title={new Date(comment.created_at).toLocaleString()}
                          className="text-muted-foreground tabular-nums"
                        >
                          {formatRelativeTime(comment.created_at)}
                        </time>
                        {isEdited ? (
                          <span
                            title={`Edited ${new Date(comment.updated_at).toLocaleString()}`}
                            className="text-[11px] text-muted-foreground"
                          >
                            (edited)
                          </span>
                        ) : null}
                      </div>

                      {canModify && !isEditingThis ? (
                        <div className="flex items-center gap-0.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label="Edit comment"
                            onClick={() => {
                              setEditingComment(comment);
                              editForm.reset({ body: comment.body });
                            }}
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label="Delete comment"
                            onClick={() => setDeletingComment(comment)}
                            className="text-muted-foreground hover:text-priority-urgent"
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      ) : null}
                    </div>

                    {isEditingThis ? (
                      <form
                        onSubmit={editForm.handleSubmit((values) =>
                          updateMutation.mutate({
                            commentId: comment.id,
                            body: values.body,
                          }),
                        )}
                        className="mt-2.5 space-y-2"
                        noValidate
                      >
                        <Textarea
                          rows={3}
                          aria-label="Edit comment body"
                          disabled={updateMutation.isPending}
                          {...editForm.register("body")}
                        />
                        {editForm.formState.errors.body ? (
                          <p className="text-xs text-destructive">
                            {editForm.formState.errors.body.message}
                          </p>
                        ) : null}
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={updateMutation.isPending}
                            onClick={() => setEditingComment(null)}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="submit"
                            size="sm"
                            disabled={updateMutation.isPending}
                          >
                            {updateMutation.isPending ? "Saving..." : "Save"}
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/95">
                        {comment.body}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}

            {total > COMMENTS_PAGE_SIZE ? (
              <div className="flex items-center justify-between pt-2 pl-9 text-xs text-muted-foreground">
                <span className="tabular-nums">
                  Showing {offset + 1}–
                  {Math.min(offset + comments.length, total)} of {total}
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={offset === 0}
                    onClick={() =>
                      setOffset(Math.max(0, offset - COMMENTS_PAGE_SIZE))
                    }
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Older
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={offset + COMMENTS_PAGE_SIZE >= total}
                    onClick={() => setOffset(offset + COMMENTS_PAGE_SIZE)}
                  >
                    Newer
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* New Comment Composer */}
        <form
          onSubmit={composerForm.handleSubmit((values) =>
            createMutation.mutate(values),
          )}
          className="rounded-lg border border-border bg-card p-3 space-y-2.5"
          noValidate
        >
          <Textarea
            rows={3}
            aria-label="Add a comment"
            placeholder="Write a comment... (Ctrl+Enter or Cmd+Enter to post)"
            disabled={createMutation.isPending}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                void composerForm.handleSubmit((values) =>
                  createMutation.mutate(values),
                )();
              }
            }}
            className="border-0 bg-transparent px-1 py-1 shadow-none focus-visible:ring-0"
            {...composerForm.register("body")}
          />
          {composerForm.formState.errors.body ? (
            <p className="px-1 text-xs text-destructive">
              {composerForm.formState.errors.body.message}
            </p>
          ) : null}
          <div className="flex items-center justify-between border-t border-border pt-2">
            <span className="text-[11px] text-muted-foreground">
              <kbd className="rounded border border-border bg-muted px-1 py-0.5 font-mono text-[10px]">
                Ctrl/⌘+Enter
              </kbd>{" "}
              to submit
            </span>
            <Button
              type="submit"
              size="sm"
              disabled={createMutation.isPending}
            >
              {createMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Posting...
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  Comment
                </>
              )}
            </Button>
          </div>
        </form>
      </section>

      <Dialog
        open={Boolean(deletingComment)}
        onOpenChange={(open) => {
          if (!open) setDeletingComment(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete comment?</DialogTitle>
            <DialogDescription>
              This permanently removes the comment from the issue thread.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deleteMutation.isPending}
              onClick={() => setDeletingComment(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (deletingComment) {
                  deleteMutation.mutate(deletingComment.id);
                }
              }}
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete comment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
