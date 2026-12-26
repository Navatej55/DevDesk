"use client";

import { Skeleton } from "@/components/ui/skeleton";

export function DashboardSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-6 w-52" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-24 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-8 w-24 rounded-md" />
        </div>
      </div>

      {/* Unified summary strip skeleton */}
      <div className="grid grid-cols-2 divide-x divide-border overflow-hidden rounded-lg border border-border bg-card lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="space-y-2 px-4 py-3">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-14" />
          </div>
        ))}
      </div>

      {/* Asymmetric Command Center skeleton */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,1fr)]">
        <div className="space-y-5">
          <Skeleton className="h-48 w-full rounded-lg border border-border" />
          <Skeleton className="h-48 w-full rounded-lg border border-border" />
          <Skeleton className="h-44 w-full rounded-lg border border-border" />
        </div>
        <div className="space-y-5">
          <Skeleton className="h-56 w-full rounded-lg border border-border" />
          <Skeleton className="h-44 w-full rounded-lg border border-border" />
          <Skeleton className="h-36 w-full rounded-lg border border-border" />
        </div>
      </div>
    </div>
  );
}

export function ProjectDirectoryRowsSkeleton() {
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className="hidden grid-cols-12 border-b bg-muted/40 px-4 py-2.5 md:grid">
        <Skeleton className="col-span-6 h-3 w-20" />
        <Skeleton className="col-span-2 ml-auto h-3 w-12" />
        <Skeleton className="col-span-2 ml-auto h-3 w-12" />
        <Skeleton className="col-span-2 ml-auto h-3 w-14" />
      </div>
      <div className="divide-y">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="grid grid-cols-1 items-center gap-3 px-4 py-3.5 md:grid-cols-12"
          >
            <div className="space-y-2 md:col-span-6">
              <div className="flex items-center gap-2.5">
                <Skeleton className="h-5 w-12 rounded" />
                <Skeleton className="h-4 w-44" />
              </div>
              <Skeleton className="h-3 w-64 max-w-full" />
            </div>
            <Skeleton className="hidden h-4 w-8 justify-self-end md:col-span-2 md:block" />
            <Skeleton className="hidden h-4 w-8 justify-self-end md:col-span-2 md:block" />
            <Skeleton className="hidden h-7 w-7 justify-self-end rounded md:col-span-2 md:block" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ProjectsDirectorySkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        <Skeleton className="h-8 w-28 rounded-md" />
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton className="h-8 w-full rounded-md sm:max-w-xs" />
        <Skeleton className="h-8 w-36 rounded-md" />
      </div>

      <ProjectDirectoryRowsSkeleton />
    </div>
  );
}

export function ProjectDetailBodySkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2.5">
          <div className="flex items-center gap-2.5">
            <Skeleton className="h-5 w-14 rounded" />
            <Skeleton className="h-7 w-56" />
          </div>
          <Skeleton className="h-4 w-80 max-w-full" />
          <Skeleton className="h-3.5 w-48" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-32 rounded-md" />
          <Skeleton className="h-8 w-24 rounded-md" />
        </div>
      </div>

      <div className="space-y-2.5">
        <Skeleton className="h-9 w-full rounded-md" />
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-8 w-24 rounded-md" />
          <Skeleton className="h-8 w-32 rounded-md" />
        </div>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-2 lg:grid lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="min-w-[272px] shrink-0 space-y-2.5 rounded-lg border bg-muted/20 p-3 lg:min-w-0"
          >
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-24 w-full rounded-md" />
            <Skeleton className="h-24 w-full rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ProjectDetailSkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-4 w-28" />
      <ProjectDetailBodySkeleton />
    </div>
  );
}

export function IssuesListSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-36" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        <Skeleton className="h-8 w-24 rounded-md" />
      </div>

      <div className="space-y-2.5">
        <Skeleton className="h-9 w-full rounded-md" />
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border bg-card">
        <div className="border-b bg-muted/40 px-4 py-2.5">
          <Skeleton className="h-3 w-full max-w-2xl" />
        </div>
        <div className="divide-y">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-4 px-4 py-3">
              <Skeleton className="h-4 w-16 shrink-0" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-5 w-14 rounded" />
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="hidden h-4 w-20 md:block" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function IssueDetailSkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-4 w-56" />
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="space-y-6">
          <div className="space-y-4 rounded-lg border bg-card p-6">
            <div className="flex items-center justify-between">
              <div className="flex gap-2">
                <Skeleton className="h-5 w-16" />
                <Skeleton className="h-5 w-14" />
                <Skeleton className="h-5 w-20" />
              </div>
              <Skeleton className="h-8 w-16 rounded-md" />
            </div>
            <Skeleton className="h-7 w-3/4" />
            <Skeleton className="h-28 w-full" />
          </div>
          <Skeleton className="h-56 w-full rounded-lg border" />
        </div>
        <Skeleton className="h-96 w-full rounded-lg border" />
      </div>
    </div>
  );
}

export function SettingsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2 border-b pb-5">
        <Skeleton className="h-7 w-32" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-56 w-full rounded-lg border" />
        <Skeleton className="h-56 w-full rounded-lg border" />
      </div>
      <Skeleton className="h-64 w-full rounded-lg border" />
    </div>
  );
}

export function KnowledgeBaseSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-32 rounded-md" />
          <Skeleton className="h-8 w-32 rounded-md" />
        </div>
      </div>
      <Skeleton className="h-40 w-full rounded-lg border" />
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <Skeleton className="h-8 w-full rounded-md lg:max-w-xs" />
        <div className="flex gap-2">
          <Skeleton className="h-8 w-32 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
        </div>
      </div>
      <div className="divide-y rounded-lg border bg-card">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="space-y-2">
              <Skeleton className="h-4 w-56" />
              <Skeleton className="h-3 w-40" />
            </div>
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function AiAssistantSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-44 rounded-md" />
          <Skeleton className="h-8 w-24 rounded-md" />
        </div>
      </div>
      <Skeleton className="h-[420px] w-full rounded-lg border" />
      <Skeleton className="h-24 w-full rounded-lg border" />
    </div>
  );
}

export function RouteLoadingSkeleton({
  breadcrumb,
}: {
  breadcrumb?: string;
}) {
  if (breadcrumb === "Projects") {
    return <ProjectsDirectorySkeleton />;
  }
  if (breadcrumb === "Project") {
    return <ProjectDetailSkeleton />;
  }
  if (breadcrumb === "All Issues" || breadcrumb === "My Issues") {
    return <IssuesListSkeleton />;
  }
  if (breadcrumb === "Issue") {
    return <IssueDetailSkeleton />;
  }
  if (breadcrumb === "Knowledge Base") {
    return <KnowledgeBaseSkeleton />;
  }
  if (breadcrumb === "AI Assistant") {
    return <AiAssistantSkeleton />;
  }
  if (breadcrumb === "Settings") {
    return <SettingsSkeleton />;
  }
  return <DashboardSkeleton />;
}
