"use client";

import { Suspense } from "react";

import { WorkspaceIssuesView } from "@/components/issues/workspace-issues-view";
import { AppShell } from "@/components/layout/app-shell";
import { IssuesListSkeleton } from "@/components/layout/route-loading-skeleton";

export default function AllIssuesPage() {
  return (
    <Suspense
      fallback={
        <AppShell breadcrumb="All Issues">
          <IssuesListSkeleton />
        </AppShell>
      }
    >
      <WorkspaceIssuesView mode="all" />
    </Suspense>
  );
}
