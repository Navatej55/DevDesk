"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Pencil } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { EmptyWorkspaceGate } from "@/components/dashboard/empty-workspace-gate";
import { IssueCommentsSection } from "@/components/issues/issue-comments-section";
import { IssuePropertiesPanel } from "@/components/issues/issue-properties-panel";
import { IssueTypeBadge } from "@/components/issues/issue-type-badge";
import { PriorityIndicator } from "@/components/issues/priority-indicator";
import { StatusBadge } from "@/components/issues/status-badge";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ApiRequestError } from "@/lib/api-client";
import { issuesApi } from "@/lib/api/issues";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";

const issueContentSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Title must be at least 2 characters")
    .max(500, "Title must be under 500 characters"),
  description: z
    .string()
    .max(20000, "Description must be under 20,000 characters")
    .optional(),
});

type IssueContentValues = z.infer<typeof issueContentSchema>;

function IssueDetailContent() {
  const params = useParams<{ issueId: string }>();
  const issueId = params.issueId;
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const rawFrom = searchParams.get("from");
  const safeFrom = rawFrom && rawFrom.startsWith("/") ? rawFrom : null;

  const { token, user, activeOrgId } = useAuthStore();
  const organizations = user?.organizations ?? [];
  const activeOrg =
    organizations.find((org) => org.id === activeOrgId) ?? organizations[0];
  const orgId = activeOrg?.id;

  // Redirect cleanly if user switches workspaces while viewing an issue
  const prevOrgIdRef = useRef<string | undefined>(orgId);
  useEffect(() => {
    if (prevOrgIdRef.current && orgId && prevOrgIdRef.current !== orgId) {
      router.replace("/issues");
    }
    prevOrgIdRef.current = orgId;
  }, [orgId, router]);

  const issueQuery = useQuery({
    queryKey: queryKeys.issues.detail(orgId, issueId),
    queryFn: () => issuesApi.get(token!, orgId!, issueId),
    enabled: Boolean(token && orgId && issueId),
    retry: false,
  });

  const [isEditingContent, setIsEditingContent] = useState(false);

  const contentForm = useForm<IssueContentValues>({
    resolver: zodResolver(issueContentSchema),
    defaultValues: { title: "", description: "" },
  });

  const isDirty = isEditingContent && contentForm.formState.isDirty;

  // Warn before browser tab unload if unsaved edits exist
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  const updateContentMutation = useMutation({
    mutationFn: (values: IssueContentValues) =>
      issuesApi.update(token!, orgId!, issueId, {
        title: values.title,
        description: values.description?.trim() || null,
      }),
    onSuccess: async (updated) => {
      queryClient.setQueryData(
        queryKeys.issues.detail(orgId, issueId),
        updated,
      );
      await queryClient.invalidateQueries({
        queryKey: queryKeys.issues.root(orgId),
      });
      setIsEditingContent(false);
      toast.success("Issue updated");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiRequestError ? err.message : "Failed to save changes",
      );
    },
  });

  if (user && organizations.length === 0) {
    return (
      <AppShell breadcrumb="Get Started">
        <EmptyWorkspaceGate />
      </AppShell>
    );
  }

  const issue = issueQuery.data;
  const isModerator =
    activeOrg?.role === "owner" || activeOrg?.role === "admin";
  const canDeleteIssue =
    Boolean(issue) &&
    (isModerator || issue?.reporter?.id === user?.id);

  const backHref =
    safeFrom ?? (issue ? `/projects/${issue.project.id}` : "/issues");
  const backLabel = safeFrom?.startsWith("/issues/my")
    ? "Back to My Issues"
    : safeFrom?.startsWith("/issues")
      ? "Back to All Issues"
      : issue
        ? `Back to ${issue.project.key}`
        : "Back to Issues";

  const startEditing = () => {
    if (!issue) return;
    contentForm.reset({
      title: issue.title,
      description: issue.description ?? "",
    });
    setIsEditingContent(true);
  };

  const handleCancelEdit = () => {
    if (
      isDirty &&
      !window.confirm("Discard unsaved edits to title and description?")
    ) {
      return;
    }
    setIsEditingContent(false);
  };

  return (
    <AppShell breadcrumb={issue ? issue.issue_key : "Issue"}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <nav
            aria-label="Issue breadcrumb"
            className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
          >
            <Link
              href={backHref}
              className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {backLabel}
            </Link>
            {issue ? (
              <>
                <span>/</span>
                <Link
                  href={`/projects/${issue.project.id}`}
                  className="hover:text-foreground hover:underline"
                >
                  {issue.project.key} — {issue.project.name}
                </Link>
                <span>/</span>
                <span className="font-mono font-medium text-foreground">
                  {issue.issue_key}
                </span>
              </>
            ) : null}
          </nav>
        </div>

        {issueQuery.isLoading ? (
          <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
            <div className="space-y-4">
              <Skeleton className="h-8 w-3/4" />
              <Skeleton className="h-36 w-full rounded-lg" />
              <Skeleton className="h-48 w-full rounded-lg" />
            </div>
            <Skeleton className="h-80 w-full rounded-lg" />
          </div>
        ) : issueQuery.isError || !issue || !orgId ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <p className="text-sm font-medium">
                {issueQuery.error instanceof ApiRequestError &&
                (issueQuery.error.status === 404 ||
                  issueQuery.error.status === 403)
                  ? "Issue not found or inaccessible in this workspace"
                  : "Unable to load issue details"}
              </p>
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<Link href={safeFrom ?? "/issues"} />}
              >
                Return to Issues
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
            {/* Main Column */}
            <div className="min-w-0 space-y-6">
              <Card>
                <CardContent className="space-y-4 p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className="font-mono text-xs font-semibold"
                      >
                        {issue.issue_key}
                      </Badge>
                      <IssueTypeBadge type={issue.type} />
                      <StatusBadge status={issue.status} />
                      <PriorityIndicator priority={issue.priority} />
                    </div>

                    {!isEditingContent ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={startEditing}
                      >
                        <Pencil className="mr-1.5 h-3.5 w-3.5" />
                        Edit
                      </Button>
                    ) : isDirty ? (
                      <Badge variant="secondary" className="text-[11px]">
                        Unsaved changes
                      </Badge>
                    ) : null}
                  </div>

                  {isEditingContent ? (
                    <form
                      onSubmit={contentForm.handleSubmit((values) =>
                        updateContentMutation.mutate(values),
                      )}
                      className="space-y-4"
                      noValidate
                    >
                      <div className="space-y-1.5">
                        <Label htmlFor="edit-issue-title">Title</Label>
                        <Input
                          id="edit-issue-title"
                          disabled={updateContentMutation.isPending}
                          {...contentForm.register("title")}
                        />
                        {contentForm.formState.errors.title ? (
                          <p className="text-xs text-destructive">
                            {contentForm.formState.errors.title.message}
                          </p>
                        ) : null}
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="edit-issue-description">
                          Description
                        </Label>
                        <Textarea
                          id="edit-issue-description"
                          rows={6}
                          placeholder="Add technical context, reproduction steps, or acceptance criteria..."
                          disabled={updateContentMutation.isPending}
                          {...contentForm.register("description")}
                        />
                        {contentForm.formState.errors.description ? (
                          <p className="text-xs text-destructive">
                            {contentForm.formState.errors.description.message}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={updateContentMutation.isPending}
                          onClick={handleCancelEdit}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="submit"
                          size="sm"
                          disabled={updateContentMutation.isPending}
                        >
                          {updateContentMutation.isPending ? (
                            <>
                              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                              Saving...
                            </>
                          ) : (
                            "Save changes"
                          )}
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-3">
                      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
                        {issue.title}
                      </h1>
                      {issue.description ? (
                        <div className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
                          {issue.description}
                        </div>
                      ) : (
                        <p className="text-sm italic text-muted-foreground">
                          No description provided.
                        </p>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>

              <IssueCommentsSection
                orgId={orgId}
                issueId={issue.id}
                isModerator={isModerator}
              />
            </div>

            {/* Right Properties Panel */}
            <aside className="space-y-4">
              <IssuePropertiesPanel
                issue={issue}
                orgId={orgId}
                canDelete={canDeleteIssue}
                onDeleted={() =>
                  router.replace(safeFrom ?? `/projects/${issue.project.id}`)
                }
              />
            </aside>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function IssueDetailPage() {
  return (
    <Suspense
      fallback={
        <AppShell breadcrumb="Issue">
          <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
            <Skeleton className="h-64 w-full rounded-lg" />
            <Skeleton className="h-80 w-full rounded-lg" />
          </div>
        </AppShell>
      }
    >
      <IssueDetailContent />
    </Suspense>
  );
}
