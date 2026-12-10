"use client";

import { Suspense } from "react";

import { WorkspaceIssuesView } from "@/components/issues/workspace-issues-view";
import { AppShell } from "@/components/layout/app-shell";
import { Skeleton } from "@/components/ui/skeleton";

export default function AllIssuesPage() {
  return (
    <Suspense
      fallback={
        <AppShell breadcrumb="All Issues">
          <div className="space-y-4">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-64 w-full rounded-lg" />
          </div>
        </AppShell>
      }
    >
      <WorkspaceIssuesView mode="all" />
    </Suspense>
  );
}
