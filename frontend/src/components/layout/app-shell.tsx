"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  Bot,
  CheckCircle2,
  CircleDot,
  FolderKanban,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Settings,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { AuthGuard } from "@/components/auth/auth-guard";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { WorkspaceSwitcher } from "@/components/layout/workspace-switcher";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { api } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";

interface NavItem {
  label: string;
  href?: string;
  icon: React.ComponentType<{ className?: string }>;
  phaseBadge?: string;
}

const navItems: NavItem[] = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Projects", href: "/projects", icon: FolderKanban },
  { label: "My Issues", href: "/issues/my", icon: CheckCircle2 },
  { label: "All Issues", href: "/issues", icon: CircleDot },
  { label: "Knowledge Base", icon: BookOpen, phaseBadge: "P4" },
  { label: "AI Assistant", icon: Bot, phaseBadge: "P4" },
  { label: "Reports & Analytics", icon: BarChart3, phaseBadge: "P5" },
  { label: "Settings", href: "/settings", icon: Settings },
];

interface AppShellProps {
  breadcrumb: string;
  children: React.ReactNode;
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const { token, user, clearSession } = useAuthStore();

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

  const initials =
    user?.full_name
      .split(" ")
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() ?? "DD";

  return (
    <div className="flex h-full flex-col justify-between p-3">
      <div className="space-y-4">
        <div className="flex items-center gap-2 px-1.5 pt-1">
          <div className="flex h-6 w-6 items-center justify-center rounded bg-primary text-primary-foreground">
            <Layers className="h-3.5 w-3.5" />
          </div>
          <span className="text-sm font-semibold tracking-tight">DevDesk</span>
          <Badge variant="outline" className="ml-auto text-[10px] font-normal">
            v0.3
          </Badge>
        </div>

        <WorkspaceSwitcher />

        <nav aria-label="Primary navigation" className="space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            if (!item.href) {
              return (
                <div
                  key={item.label}
                  aria-disabled="true"
                  title={`Planned for Phase ${item.phaseBadge?.slice(1)}`}
                  className="flex cursor-not-allowed items-center justify-between rounded-md px-2.5 py-1.5 text-sm text-muted-foreground/55"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    {item.phaseBadge}
                  </span>
                </div>
              );
            }

            const isActive =
              item.href === "/" || item.href === "/issues"
                ? pathname === item.href
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.label}
                href={item.href}
                onClick={onNavigate}
                className={`flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors ${
                  isActive
                    ? "bg-accent font-medium text-accent-foreground"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3">
        <Separator />
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-medium text-secondary-foreground">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium">{user?.full_name}</p>
              <p className="truncate text-[11px] text-muted-foreground">
                {user?.email}
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => void handleSignOut()}
            aria-label="Sign out"
            title="Sign out"
            className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
          >
            <LogOut className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ breadcrumb, children }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, activeOrgId } = useAuthStore();

  const activeOrg =
    user?.organizations.find((o) => o.id === activeOrgId) ??
    user?.organizations[0];

  return (
    <AuthGuard>
      <div className="flex min-h-screen bg-background text-foreground">
        {/* Desktop Sidebar */}
        <aside className="hidden w-60 shrink-0 border-r bg-sidebar md:block">
          <div className="sticky top-0 h-screen">
            <SidebarContent />
          </div>
        </aside>

        {/* Mobile Slide-Over Drawer */}
        {mobileOpen ? (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div
              className="fixed inset-0 bg-black/40 backdrop-blur-xs"
              onClick={() => setMobileOpen(false)}
            />
            <aside className="relative z-10 h-full w-64 border-r bg-sidebar shadow-lg">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close navigation menu"
                onClick={() => setMobileOpen(false)}
                className="absolute top-3 right-2 h-7 w-7"
              >
                <X className="h-4 w-4" />
              </Button>
              <SidebarContent onNavigate={() => setMobileOpen(false)} />
            </aside>
          </div>
        ) : null}

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b bg-background/95 px-4 backdrop-blur sm:px-6">
            <div className="flex items-center gap-2.5 text-sm">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Open navigation menu"
                onClick={() => setMobileOpen(true)}
                className="h-8 w-8 md:hidden"
              >
                <Menu className="h-4 w-4" />
              </Button>
              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5">
                <span className="truncate text-muted-foreground">
                  {activeOrg?.name ?? "Workspace"}
                </span>
                <span className="text-muted-foreground/50">/</span>
                <span className="font-medium">{breadcrumb}</span>
              </nav>
            </div>

            <div className="flex items-center gap-2">
              <ThemeToggle />
            </div>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
            {children}
          </main>
        </div>
      </div>
    </AuthGuard>
  );
}
