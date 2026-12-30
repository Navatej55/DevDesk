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
import { AppShell, type BreadcrumbSegment } from "@/components/layout/app-shell";
import { IssueDetailSkeleton } from "@/components/layout/route-loading-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/state-blocks";
import { Textarea } from "@/components/ui/textarea";
import { MarkdownContent } from "@/features/ai-assistant/components/markdown-content";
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
    Boolean(issue) && (isModerator || issue?.reporter?.id === user?.id);

  const backHref =
    safeFrom ?? (issue ? `/projects/${issue.project.id}` : "/issues");
  const backLabel = safeFrom?.startsWith("/issues/my")
    ? "Back to My Issues"
    : safeFrom?.startsWith("/issues")
      ? "Back to All Issues"
      : safeFrom === "/"
        ? "Back to Dashboard"
        : issue
          ? `Back to ${issue.project.key}`
          : "Back to Issues";

  const breadcrumbs: BreadcrumbSegment[] = issue
    ? [
        { label: "Projects", href: "/projects" },
        { label: issue.project.key, href: `/projects/${issue.project.id}` },
        { label: issue.issue_key },
      ]
    : [{ label: "Issues", href: "/issues" }, { label: "Issue" }];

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
    <AppShell
      breadcrumb={issue ? issue.issue_key : "Issue"}
      breadcrumbs={breadcrumbs}
      contentWidth="wide"
      loadingFallback={<IssueDetailSkeleton />}
    >
      <div className="space-y-5">
        <div>
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {backLabel}
          </Link>
        </div>

        {issueQuery.isLoading ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_296px]">
            <div className="space-y-5">
              <Skeleton className="h-8 w-3/4" />
              <Skeleton className="h-32 w-full rounded-lg" />
              <Skeleton className="h-52 w-full rounded-lg" />
            </div>
            <Skeleton className="h-80 w-full rounded-lg" />
          </div>
        ) : issueQuery.isError || !issue || !orgId ? (
          <EmptyState
            title={
              issueQuery.error instanceof ApiRequestError &&
              (issueQuery.error.status === 404 ||
                issueQuery.error.status === 403)
                ? "Issue not found or inaccessible in this workspace"
                : "Unable to load issue details"
            }
            description="Check your workspace permissions or return to the issue list."
            action={
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<Link href={safeFrom ?? "/issues"} />}
              >
                Return to Issues
              </Button>
            }
          />
        ) : (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_296px]">
            {/* Main Column: Notion/Linear clean editorial surface */}
            <div className="min-w-0 space-y-8">
              <section aria-label="Issue content" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="outline"
                      className="rounded-md px-2 font-mono text-xs font-semibold"
                    >
                      {issue.issue_key}
                    </Badge>
                    {isDirty ? (
                      <Badge variant="warning" className="text-[11px]">
                        Unsaved changes
                      </Badge>
                    ) : null}
                  </div>

                  {!isEditingContent ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={startEditing}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </Button>
                  ) : null}
                </div>

                {isEditingContent ? (
                  <form
                    onSubmit={contentForm.handleSubmit((values) =>
                      updateContentMutation.mutate(values),
                    )}
                    className="space-y-4 rounded-lg border border-border bg-card p-5"
                    noValidate
                  >
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-issue-title">Title</Label>
                      <Input
                        id="edit-issue-title"
                        disabled={updateContentMutation.isPending}
                        aria-invalid={Boolean(contentForm.formState.errors.title)}
                        className="h-9 text-sm font-medium"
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
                        rows={7}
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
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Saving...
                          </>
                        ) : (
                          "Save changes"
                        )}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-3 border-b border-border pb-6">
                    <h1 className="font-heading text-2xl font-semibold tracking-[-0.025em] text-foreground">
                      {issue.title}
                    </h1>
                    {issue.description ? (
                      <div className="max-w-3xl text-foreground/90">
                        <MarkdownContent content={issue.description} />
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={startEditing}
                        className="text-[13px] text-muted-foreground transition-colors hover:text-foreground"
                      >
                        Add a description...
                      </button>
                    )}
                  </div>
                )}
              </section>

              <IssueCommentsSection
                orgId={orgId}
                issueId={issue.id}
                isModerator={isModerator}
              />
            </div>

            {/* Right Properties Sidebar */}
            <aside className="lg:sticky lg:top-16 lg:self-start">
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
          <IssueDetailSkeleton />
        </AppShell>
      }
    >
      <IssueDetailContent />
    </Suspense>
  );
}
