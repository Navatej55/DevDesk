"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  CornerDownLeft,
  FolderKanban,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Sun,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  buildFilterQueryString,
  loadSavedIssueFilters,
} from "@/components/issues/issue-filter-storage";
import { NAV_GROUPS } from "@/components/layout/navigation-config";
import { projectsApi } from "@/lib/api/projects";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useThemeStore } from "@/stores/theme-store";

interface CommandItem {
  id: string;
  group: "Navigation" | "Projects" | "Actions" | "Workspaces";
  label: string;
  description?: string;
  keywords?: string[];
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreateIssue: () => void;
  onCreateProject: () => void;
  anchorRef?: React.RefObject<HTMLElement | null>;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  return target.isContentEditable;
}

function isElementHidden(element: HTMLElement): boolean {
  let node: HTMLElement | null = element;
  while (node) {
    if (node.hidden) {
      return true;
    }
    const style = window.getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

export function CommandPalette({
  open,
  onOpenChange,
  onCreateIssue,
  onCreateProject,
  anchorRef,
}: CommandPaletteProps) {
  const uid = useId();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { token, user, activeOrgId, setActiveOrgId } = useAuthStore();
  const { theme, toggleTheme } = useThemeStore();

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const organizations = useMemo(() => user?.organizations ?? [], [user]);
  const activeOrg =
    organizations.find((org) => org.id === activeOrgId) ?? organizations[0];
  const orgId = activeOrg?.id;
  const canManageProjects =
    activeOrg?.role === "owner" || activeOrg?.role === "admin";

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects.all(orgId),
    queryFn: () => projectsApi.list(token!, orgId!),
    enabled: Boolean(open && token && orgId),
  });

  // Single global Ctrl+K / Cmd+K shortcut listener mounted via AppShell.
  // Skips editable inputs/textareas/selects so typing is never interrupted.
  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.shiftKey) {
        return;
      }
      const isCommandKey = event.ctrlKey || event.metaKey;
      if (!isCommandKey || event.key.toLowerCase() !== "k") {
        return;
      }

      // Next.js Cache Components can keep previously visited pages mounted with
      // display: none. Ignore global shortcuts from hidden route instances.
      const anchor = anchorRef?.current;
      if (anchor && isElementHidden(anchor)) {
        return;
      }

      const activeEl = document.activeElement;
      const inPaletteInput =
        open && inputRef.current && event.target === inputRef.current;

      if (!inPaletteInput && isEditableElement(event.target)) {
        return;
      }
      if (!inPaletteInput && isEditableElement(activeEl)) {
        return;
      }

      event.preventDefault();
      if (!open) {
        previousFocusRef.current =
          activeEl instanceof HTMLElement ? activeEl : null;
        setQuery("");
        setActiveIndex(0);
        onOpenChange(true);
      } else {
        onOpenChange(false);
      }
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [anchorRef, open, onOpenChange]);

  // Manage focus when opening/closing the dialog.
  useEffect(() => {
    if (open) {
      const frame = window.requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(frame);
    }

    const restoreTarget = previousFocusRef.current;
    previousFocusRef.current = null;
    if (restoreTarget && document.contains(restoreTarget)) {
      window.requestAnimationFrame(() => {
        restoreTarget.focus();
      });
    }
  }, [open]);

  const commands = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [];

    for (const group of NAV_GROUPS) {
      for (const nav of group.items) {
        if (!nav.href) continue;
        const targetHref = nav.href;
        items.push({
          id: `nav-${targetHref}`,
          group: "Navigation",
          label: nav.label,
          description: `Go to ${nav.label}`,
          keywords: nav.keywords,
          icon: nav.icon,
          onSelect: () => {
            onOpenChange(false);
            if (targetHref === "/issues" || targetHref === "/issues/my") {
              const saved = loadSavedIssueFilters(orgId);
              const qs = saved
                ? buildFilterQueryString(saved, {
                    includeAssignee: targetHref === "/issues",
                  })
                : "";
              router.push(qs ? `${targetHref}?${qs}` : targetHref);
              return;
            }
            router.push(targetHref);
          },
        });
      }
    }

    if (orgId) {
      items.push({
        id: "action-new-issue",
        group: "Actions",
        label: "New Issue",
        description: `Create a task or bug in ${activeOrg?.name ?? "workspace"}`,
        keywords: ["create", "task", "bug", "ticket"],
        icon: Plus,
        onSelect: () => {
          onOpenChange(false);
          onCreateIssue();
        },
      });
    }

    if (orgId && canManageProjects) {
      items.push({
        id: "action-new-project",
        group: "Actions",
        label: "New Project",
        description: `Create a project in ${activeOrg?.name ?? "workspace"}`,
        keywords: ["create", "project", "board"],
        icon: Plus,
        onSelect: () => {
          onOpenChange(false);
          onCreateProject();
        },
      });
    }

    items.push({
      id: "action-toggle-theme",
      group: "Actions",
      label: `Switch to ${theme === "dark" ? "Light" : "Dark"} Theme`,
      description: "Toggle DevDesk color theme",
      keywords: ["theme", "mode", "dark", "light", "appearance"],
      icon: theme === "dark" ? Sun : Moon,
      onSelect: () => {
        toggleTheme();
        onOpenChange(false);
      },
    });

    items.push({
      id: "action-refresh-health",
      group: "Actions",
      label: "Refresh System Health",
      description: "Re-run backend, database, and Redis health checks",
      keywords: ["health", "status", "ping", "api", "redis", "postgres"],
      icon: RefreshCw,
      onSelect: () => {
        void queryClient.invalidateQueries({ queryKey: ["system", "health"] });
        toast.success("Refreshing system health");
        onOpenChange(false);
      },
    });

    for (const project of projectsQuery.data ?? []) {
      items.push({
        id: `project-${project.id}`,
        group: "Projects",
        label: `${project.key} — ${project.name}`,
        description: `${project.open_issue_count} open · ${project.issue_count} total`,
        keywords: [project.key, project.name, "project", "board", "kanban"],
        icon: FolderKanban,
        onSelect: () => {
          onOpenChange(false);
          router.push(`/projects/${project.id}`);
        },
      });
    }

    for (const org of organizations) {
      if (org.id === activeOrg?.id) continue;
      items.push({
        id: `workspace-${org.id}`,
        group: "Workspaces",
        label: `Switch to ${org.name}`,
        description: `Role: ${org.role}`,
        keywords: ["org", "organization", "workspace", org.name, org.slug],
        icon: ArrowLeftRight,
        onSelect: () => {
          if (typeof window !== "undefined") {
            const currentPath = window.location.pathname;
            if (currentPath === "/issues" || currentPath === "/issues/my") {
              const saved = loadSavedIssueFilters(org.id);
              const qs = saved
                ? buildFilterQueryString(saved, {
                    includeAssignee: currentPath === "/issues",
                  })
                : "";
              const nextUrl = qs ? `${currentPath}?${qs}` : currentPath;
              window.history.replaceState(null, "", nextUrl);
            }
          }
          setActiveOrgId(org.id);
          toast.success(`Switched to ${org.name}`);
          onOpenChange(false);
        },
      });
    }

    return items;
  }, [
    activeOrg?.id,
    activeOrg?.name,
    canManageProjects,
    onCreateIssue,
    onCreateProject,
    onOpenChange,
    orgId,
    organizations,
    projectsQuery.data,
    queryClient,
    router,
    setActiveOrgId,
    theme,
    toggleTheme,
  ]);

  const filteredItems = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return commands;
    return commands.filter((item) => {
      const haystack = [
        item.label,
        item.description ?? "",
        item.group,
        ...(item.keywords ?? []),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [commands, query]);

  const safeActiveIndex =
    filteredItems.length === 0
      ? 0
      : Math.min(activeIndex, filteredItems.length - 1);

  useEffect(() => {
    if (!open || filteredItems.length === 0) return;
    itemRefs.current[safeActiveIndex]?.scrollIntoView?.({ block: "nearest" });
  }, [open, safeActiveIndex, filteredItems.length]);

  const groupedSections = useMemo(() => {
    const order: CommandItem["group"][] = [
      "Navigation",
      "Actions",
      "Projects",
      "Workspaces",
    ];
    let runningIndex = 0;
    return order
      .map((group) => {
        const entries = filteredItems
          .filter((item) => item.group === group)
          .map((item) => ({ item, flatIndex: runningIndex++ }));
        return { group, entries };
      })
      .filter((section) => section.entries.length > 0);
  }, [filteredItems]);

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filteredItems.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % filteredItems.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filteredItems.length === 0) return;
      setActiveIndex(
        (prev) => (prev - 1 + filteredItems.length) % filteredItems.length,
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = filteredItems[safeActiveIndex];
      target?.onSelect();
    }
  };

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          setQuery("");
          setActiveIndex(0);
        }
        onOpenChange(nextOpen);
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 isolate z-50 bg-black/55 duration-120 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <DialogPrimitive.Popup
          data-slot="command-palette"
          aria-label="Command palette"
          className="fixed top-[14vh] left-1/2 z-50 flex w-full max-w-[min(560px,calc(100%-2rem))] -translate-x-1/2 flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-[var(--shadow-overlay)] duration-150 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
        >
          <DialogPrimitive.Title className="sr-only">
            Command palette
          </DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            Search pages, projects, workspaces, and quick actions
          </DialogPrimitive.Description>

          <div className="flex items-center gap-2.5 border-b px-3.5 py-2.5">
            <Search
              className="h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              id={`${uid}-command-search`}
              name="command-search"
              ref={inputRef}
              type="text"
              role="combobox"
              aria-expanded={open}
              aria-controls="command-palette-listbox"
              aria-activedescendant={
                filteredItems[safeActiveIndex]
                  ? `cmd-opt-${filteredItems[safeActiveIndex].id}`
                  : undefined
              }
              aria-label="Search commands"
              placeholder="Jump to a page, project, or action..."
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleInputKeyDown}
              className="h-7 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
            />
            <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
              Esc
            </kbd>
          </div>

          <div
            id="command-palette-listbox"
            role="listbox"
            aria-label="Available commands"
            className="max-h-[min(360px,55vh)] overflow-y-auto p-1.5"
          >
            {groupedSections.length === 0 ? (
              <div className="px-3 py-8 text-center text-xs text-muted-foreground">
                No commands match &ldquo;{query}&rdquo;
              </div>
            ) : (
              groupedSections.map((section) => (
                <div key={section.group} className="mb-1.5 last:mb-0">
                  <p className="px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground">
                    {section.group}
                  </p>
                  <div className="space-y-0.5">
                    {section.entries.map(({ item, flatIndex }) => {
                      const Icon = item.icon;
                      const isActive = flatIndex === safeActiveIndex;
                      return (
                        <button
                          key={item.id}
                          id={`cmd-opt-${item.id}`}
                          ref={(node) => {
                            itemRefs.current[flatIndex] = node;
                          }}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={() => item.onSelect()}
                          className={cn(
                            "flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left transition-colors outline-none",
                            isActive
                              ? "bg-brand-soft text-foreground"
                              : "text-foreground/90 hover:bg-accent/60",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Icon
                              className={cn(
                                "h-4 w-4 shrink-0",
                                isActive
                                  ? "text-brand"
                                  : "text-muted-foreground",
                              )}
                              aria-hidden="true"
                            />
                            <span className="min-w-0">
                              <span className="block truncate text-[13px] font-medium">
                                {item.label}
                              </span>
                              {item.description ? (
                                <span className="block truncate text-[11px] text-muted-foreground">
                                  {item.description}
                                </span>
                              ) : null}
                            </span>
                          </span>
                          {isActive ? (
                            <CornerDownLeft
                              className="h-3.5 w-3.5 shrink-0 text-brand"
                              aria-hidden="true"
                            />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="flex items-center justify-between border-t bg-muted/35 px-3.5 py-2 text-[11px] text-muted-foreground">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-border bg-card px-1 py-0.5 font-mono text-[10px]">
                  ↑↓
                </kbd>
                Navigate
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-border bg-card px-1 py-0.5 font-mono text-[10px]">
                  ↵
                </kbd>
                Select
              </span>
            </div>
            <span>DevDesk Command</span>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
