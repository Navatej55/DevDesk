import {
  BarChart3,
  BookOpen,
  Bot,
  CheckCircle2,
  CircleDot,
  FolderKanban,
  LayoutDashboard,
  Settings,
} from "lucide-react";

export interface NavItem {
  label: string;
  href?: string;
  icon: React.ComponentType<{ className?: string }>;
  keywords?: string[];
  phaseBadge?: string;
}

export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: ReadonlyArray<NavGroup> = [
  {
    id: "overview",
    label: "Overview",
    items: [
      {
        label: "Dashboard",
        href: "/",
        icon: LayoutDashboard,
        keywords: ["home", "overview", "summary"],
      },
    ],
  },
  {
    id: "work",
    label: "Work",
    items: [
      {
        label: "Projects",
        href: "/projects",
        icon: FolderKanban,
        keywords: ["boards", "kanban", "repos"],
      },
      {
        label: "My Issues",
        href: "/issues/my",
        icon: CheckCircle2,
        keywords: ["assigned", "tasks", "mine"],
      },
      {
        label: "All Issues",
        href: "/issues",
        icon: CircleDot,
        keywords: ["bugs", "tickets", "backlog"],
      },
    ],
  },
  {
    id: "knowledge",
    label: "Knowledge",
    items: [
      {
        label: "Knowledge Base",
        href: "/knowledge",
        icon: BookOpen,
        keywords: ["docs", "pdf", "upload", "documents"],
      },
      {
        label: "AI Assistant",
        href: "/ai-assistant",
        icon: Bot,
        keywords: ["rag", "chat", "ask", "gemini"],
      },
    ],
  },
  {
    id: "system",
    label: "System",
    items: [
      {
        label: "Reports & Analytics",
        icon: BarChart3,
        phaseBadge: "P5",
      },
      {
        label: "Settings",
        href: "/settings",
        icon: Settings,
        keywords: ["workspace", "members", "invitations", "profile", "account"],
      },
    ],
  },
];

export function isNavItemActive(href: string, pathname: string): boolean {
  if (href === "/" || href === "/issues") {
    return pathname === href;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function getMonogram(name?: string | null, fallback = "DD"): string {
  if (!name) return fallback;
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}
