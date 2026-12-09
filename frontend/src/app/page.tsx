"use client";

import Link from "next/link";
import { Building2, Check, FolderKanban, Shield, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { EmptyWorkspaceGate } from "@/components/dashboard/empty-workspace-gate";
import { PendingInvitations } from "@/components/dashboard/pending-invitations";
import { SystemStatus } from "@/components/dashboard/system-status";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useAuthStore } from "@/stores/auth-store";

export default function DashboardPage() {
  const { user, activeOrgId, setActiveOrgId } = useAuthStore();

  const organizations = user?.organizations ?? [];
  const activeOrg =
    organizations.find((o) => o.id === activeOrgId) ?? organizations[0];

  if (organizations.length === 0) {
    return (
      <AppShell breadcrumb="Get Started">
        <EmptyWorkspaceGate />
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumb="Dashboard">
      <div className="space-y-6">
        <PageHeader
          title="Dashboard"
          description={
            activeOrg
              ? `Active workspace: ${activeOrg.name} (${activeOrg.slug})`
              : "Overview of your engineering workspace"
          }
          actions={
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/settings" />}>
              Workspace Settings
            </Button>
          }
        />

        <PendingInvitations />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Active Workspace
              </CardTitle>
              <Building2 className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <p className="truncate text-lg font-semibold">
                {activeOrg?.name ?? "—"}
              </p>
              <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                /{activeOrg?.slug ?? "workspace"}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Your Role
              </CardTitle>
              <Shield className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <p className="text-lg font-semibold capitalize">
                {activeOrg?.role ?? "member"}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Across {organizations.length} workspace
                {organizations.length === 1 ? "" : "s"}
              </p>
            </CardContent>
          </Card>

          <Card className="sm:col-span-2 lg:col-span-1">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                RAG Vector Schema
              </CardTitle>
              <Sparkles className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <p className="text-lg font-semibold">gemini-embedding-2</p>
              <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                vector(1536) · HNSW cosine
              </p>
            </CardContent>
          </Card>
        </div>

        <SystemStatus />

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Your Workspaces</CardTitle>
              <CardDescription>
                Switch tenant context or use the sidebar switcher to create a
                new workspace
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {organizations.map((org) => {
                const isSelected = org.id === activeOrg?.id;
                return (
                  <div
                    key={org.id}
                    className="flex items-center justify-between rounded-lg border px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">
                          {org.name}
                        </span>
                        <Badge variant="secondary" className="text-[10px] capitalize">
                          {org.role}
                        </Badge>
                      </div>
                      <p className="font-mono text-xs text-muted-foreground">
                        /{org.slug}
                      </p>
                    </div>

                    {isSelected ? (
                      <Badge variant="outline" className="gap-1 text-xs">
                        <Check className="h-3 w-3" />
                        Active
                      </Badge>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setActiveOrgId(org.id);
                          toast.success(`Switched to ${org.name}`);
                        }}
                      >
                        Switch
                      </Button>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Upcoming Modules</CardTitle>
              <CardDescription>
                Database tables are already migrated and ready for upcoming
                phases
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-start gap-3 rounded-lg border p-3">
                <FolderKanban className="mt-0.5 h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="font-medium">
                    Phase 3 — Projects, Issues &amp; Comments
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Kanban &amp; list views, priority tracking, assignments, and
                    issue comment threads.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-lg border p-3">
                <Sparkles className="mt-0.5 h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="font-medium">
                    Phase 4 — Knowledge Base &amp; Gemini RAG Assistant
                  </p>
                  <p className="text-xs text-muted-foreground">
                    R2 document uploads, Celery chunking,{" "}
                    <code className="font-mono">gemini-embedding-2</code>{" "}
                    indexing, and cited Q&amp;A.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
