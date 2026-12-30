"use client";

import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Menu, Search, X } from "lucide-react";
import { toast } from "sonner";

import { AuthGuard } from "@/components/auth/auth-guard";
import { DevDeskLogo } from "@/components/brand/devdesk-logo";
import {
  buildFilterQueryString,
  loadSavedIssueFilters,
} from "@/components/issues/issue-filter-storage";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { CommandPalette } from "@/components/layout/command-palette";
import { HealthStatusPopover } from "@/components/layout/health-status-popover";
import {
  getMonogram,
  isNavItemActive,
  NAV_GROUPS,
} from "@/components/layout/navigation-config";
import { RouteLoadingSkeleton } from "@/components/layout/route-loading-skeleton";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { WorkspaceSwitcher } from "@/components/layout/workspace-switcher";
import { ProjectFormDialog } from "@/components/projects/project-dialogs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";

export interface BreadcrumbSegment {
  label: string;
  href?: string;
}

interface AppShellProps {
  breadcrumb: string;
  breadcrumbs?: BreadcrumbSegment[];
  contentWidth?: "default" | "wide" | "full";
  fullHeight?: boolean;
  loadingFallback?: React.ReactNode;
  children: React.ReactNode;
}

const CONTENT_WIDTH_CLASSES = {
  default: "max-w-6xl",
  wide: "max-w-[1440px]",
  full: "max-w-none",
} as const;

function SidebarContent({
  onNavigate,
  onClose,
}: {
  onNavigate?: () => void;
  onClose?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { token, user, activeOrgId, clearSession } = useAuthStore();
  const activeOrg =
    user?.organizations.find((o) => o.id === activeOrgId) ??
    user?.organizations[0];

  const handleSignOut = async () => {
    try {
      await api.logout(token);
    } catch {
      // Clear client state even if backend request fails
    }
    clearSession();
    toast.success("Signed out");
    router.replace("/login");
  };

  const initials = getMonogram(user?.full_name, "DD");

  return (
    <div className="flex h-full flex-col justify-between p-3">
      <div className="space-y-4 overflow-y-auto">
        <div className="flex items-center gap-2 px-1 pt-0.5">
          <Link
            href="/"
            onClick={onNavigate}
            className="inline-flex items-center rounded-md focus-visible:ring-2 focus-visible:ring-ring/45 focus-visible:outline-none"
          >
            <DevDeskLogo size="md" showWordmark />
          </Link>
          <Badge
            variant="outline"
            className="ml-auto h-4 px-1.5 font-mono text-[10px] font-normal text-muted-foreground"
          >
            v0.4
          </Badge>
          {onClose ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Close navigation menu"
              onClick={onClose}
              className="shrink-0 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </Button>
          ) : null}
        </div>

        {user ? (
          <WorkspaceSwitcher />
        ) : (
          <Skeleton className="h-11 w-full rounded-md" />
        )}

        <nav aria-label="Primary navigation" className="space-y-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.id} className="space-y-1">
              <p className="px-2.5 text-[11px] font-medium tracking-[-0.005em] text-muted-foreground/80">
                {group.label}
              </p>

              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  if (!item.href) {
                    return (
                      <div
                        key={item.label}
                        aria-disabled="true"
                        title={`Planned for Phase ${item.phaseBadge?.slice(1)}`}
                        className="flex cursor-not-allowed items-center justify-between rounded-md px-2.5 py-1.5 text-[13px] text-muted-foreground/55"
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{item.label}</span>
                        </span>
                        <span className="rounded border border-border bg-surface-sunken px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
                          {item.phaseBadge}
                        </span>
                      </div>
                    );
                  }

                  const isActive = isNavItemActive(item.href, pathname);
                  return (
                    <Link
                      key={item.label}
                      href={item.href}
                      aria-current={isActive ? "page" : undefined}
                      onClick={(event) => {
                        onNavigate?.();
                        if (
                          (item.href === "/issues" ||
                            item.href === "/issues/my") &&
                          !event.metaKey &&
                          !event.ctrlKey &&
                          !event.shiftKey &&
                          !event.altKey &&
                          event.button === 0
                        ) {
                          const saved = loadSavedIssueFilters(activeOrg?.id);
                          const qs = saved
                            ? buildFilterQueryString(saved, {
                                includeAssignee: item.href === "/issues",
                              })
                            : "";
                          if (qs) {
                            event.preventDefault();
                            router.push(`${item.href}?${qs}`);
                          }
                        }
                      }}
                      className={cn(
                        "group relative flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition-[color,background-color] duration-150 focus-visible:ring-2 focus-visible:ring-ring/45 focus-visible:outline-none",
                        isActive
                          ? "bg-sidebar-accent font-medium text-foreground"
                          : "text-muted-foreground hover:bg-sidebar-accent/65 hover:text-foreground",
                      )}
                    >
                      {isActive ? (
                        <span
                          aria-hidden="true"
                          className="absolute top-1.5 bottom-1.5 left-0 w-[2.5px] rounded-full bg-brand"
                        />
                      ) : null}
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0 transition-colors",
                          isActive
                            ? "text-brand"
                            : "text-muted-foreground group-hover:text-foreground",
                        )}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      <div className="space-y-2.5 pt-3">
        <Separator />
        {user ? (
          <div className="flex items-center justify-between gap-2 rounded-md px-1 py-0.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-secondary font-mono text-[11px] font-semibold text-secondary-foreground">
                {initials}
              </div>
              <div className="min-w-0 leading-tight">
                <p className="truncate text-xs font-medium text-foreground">
                  {user.full_name}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {user.email}
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => void handleSignOut()}
              aria-label="Sign out"
              title="Sign out"
              className="shrink-0 text-muted-foreground hover:text-foreground"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 px-1 py-0.5">
            <Skeleton className="h-7 w-7 shrink-0 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-2.5 w-32" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SidebarStaticFallback() {
  return (
    <div className="flex h-full flex-col justify-between p-3">
      <div className="space-y-4">
        <div className="flex items-center gap-2 px-1 pt-0.5">
          <DevDeskLogo size="md" showWordmark />
          <Badge
            variant="outline"
            className="ml-auto h-4 px-1.5 font-mono text-[10px] font-normal text-muted-foreground"
          >
            v0.4
          </Badge>
        </div>
        <Skeleton className="h-11 w-full rounded-md" />
        <div className="space-y-3 pt-1">
          {Array.from({ length: 4 }).map((_, groupIdx) => (
            <div key={groupIdx} className="space-y-1.5">
              <Skeleton className="ml-2 h-2.5 w-14" />
              <Skeleton className="h-8 w-full rounded-md" />
              {groupIdx === 1 ? (
                <Skeleton className="h-8 w-full rounded-md" />
              ) : null}
            </div>
          ))}
        </div>
      </div>
      <div className="space-y-2.5">
        <Separator />
        <div className="flex items-center gap-2.5 px-1 py-0.5">
          <Skeleton className="h-7 w-7 shrink-0 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-2.5 w-32" />
          </div>
        </div>
      </div>
    </div>
  );
}

function subscribeNoop() {
  return () => {};
}

function getShortcutLabelClient(): string {
  const platform =
    typeof navigator !== "undefined"
      ? navigator.platform || navigator.userAgent
      : "";
  return /Mac|iPhone|iPad|iPod/i.test(platform) ? "⌘K" : "Ctrl+K";
}

function getShortcutLabelServer(): string {
  return "Ctrl+K";
}

export function AppShell({
  breadcrumb,
  breadcrumbs,
  contentWidth = "default",
  fullHeight = false,
  loadingFallback,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [createIssueOpen, setCreateIssueOpen] = useState(false);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const shortcutLabel = useSyncExternalStore(
    subscribeNoop,
    getShortcutLabelClient,
    getShortcutLabelServer,
  );

  const { user, activeOrgId } = useAuthStore();

  const activeOrg =
    user?.organizations.find((o) => o.id === activeOrgId) ??
    user?.organizations[0];

  // Allow Escape key to dismiss mobile drawer cleanly.
  useEffect(() => {
    if (!mobileOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [mobileOpen]);

  const trailSegments: BreadcrumbSegment[] =
    breadcrumbs && breadcrumbs.length > 0
      ? breadcrumbs
      : [{ label: breadcrumb }];

  return (
    <div
      ref={shellRef}
      className={cn(
        "flex bg-background text-foreground",
        fullHeight ? "h-dvh overflow-hidden" : "min-h-screen",
      )}
    >
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-sidebar-border bg-sidebar md:block">
        <div className="sticky top-0 h-screen">
          <Suspense fallback={<SidebarStaticFallback />}>
            <SidebarContent />
          </Suspense>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          className="fixed inset-0 z-50 flex md:hidden"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 border-r border-sidebar-border bg-sidebar shadow-[var(--shadow-overlay)]">
            <Suspense fallback={<SidebarStaticFallback />}>
              <SidebarContent
                onNavigate={() => setMobileOpen(false)}
                onClose={() => setMobileOpen(false)}
              />
            </Suspense>
          </aside>
        </div>
      ) : null}

      {/* Main Column */}
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col",
          fullHeight && "min-h-0 overflow-hidden",
        )}
      >
        <header className="sticky top-0 z-30 flex h-12 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 text-[13px]">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="shrink-0 md:hidden"
            >
              <Menu className="h-4 w-4" />
            </Button>

            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5">
              {activeOrg ? (
                <Link
                  href="/"
                  className="hidden truncate text-muted-foreground transition-colors hover:text-foreground sm:inline"
                >
                  {activeOrg.name}
                </Link>
              ) : (
                <Skeleton className="hidden h-4 w-24 sm:block" />
              )}

              {trailSegments.map((segment, idx) => {
                const isLast = idx === trailSegments.length - 1;
                return (
                  <span
                    key={`${segment.label}-${idx}`}
                    className="flex min-w-0 items-center gap-1.5"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "text-muted-foreground/45",
                        idx === 0 && "hidden sm:inline",
                      )}
                    >
                      /
                    </span>
                    {segment.href && !isLast ? (
                      <Link
                        href={segment.href}
                        className="truncate text-muted-foreground transition-colors hover:text-foreground"
                      >
                        {segment.label}
                      </Link>
                    ) : (
                      <span
                        className={cn(
                          "truncate",
                          isLast
                            ? "font-medium text-foreground"
                            : "text-muted-foreground",
                        )}
                      >
                        {segment.label}
                      </span>
                    )}
                  </span>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Command Palette Trigger */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Open command palette (${shortcutLabel})`}
              onClick={() => setCommandOpen(true)}
              className="hidden h-8 min-w-[172px] justify-between bg-surface-sunken/70 px-2.5 text-xs font-normal text-muted-foreground shadow-none hover:bg-accent hover:text-foreground lg:inline-flex"
            >
              <span className="inline-flex items-center gap-1.5">
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Quick jump...</span>
              </span>
              <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
                {shortcutLabel}
              </kbd>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={`Open command palette (${shortcutLabel})`}
              title={`Command palette (${shortcutLabel})`}
              onClick={() => setCommandOpen(true)}
              className="h-8 w-8 text-muted-foreground shadow-none lg:hidden"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>

            <HealthStatusPopover />
            <ThemeToggle />
          </div>
        </header>

        <main
          className={cn(
            "mx-auto w-full flex-1",
            fullHeight
              ? "flex min-h-0 flex-col overflow-hidden p-0"
              : "p-4 sm:p-6 lg:p-8",
            fullHeight ? "max-w-none" : CONTENT_WIDTH_CLASSES[contentWidth],
          )}
        >
          <AuthGuard
            fallback={
              loadingFallback ?? <RouteLoadingSkeleton breadcrumb={breadcrumb} />
            }
          >
            {children}
          </AuthGuard>
        </main>
      </div>

      {/* Single global Command Palette and action dialogs */}
      <CommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        onCreateIssue={() => setCreateIssueOpen(true)}
        onCreateProject={() => setCreateProjectOpen(true)}
        anchorRef={shellRef}
      />

      <CreateIssueDialog
        open={createIssueOpen}
        onOpenChange={setCreateIssueOpen}
      />

      <ProjectFormDialog
        open={createProjectOpen}
        onOpenChange={setCreateProjectOpen}
      />
    </div>
  );
}
