import {
  AlertOctagon,
  ArrowDown,
  Bug,
  CheckCircle2,
  CheckSquare,
  Circle,
  Clock,
  Eye,
  Minus,
  SignalHigh,
} from "lucide-react";

import type { IssuePriority, IssueStatus, IssueType } from "@/types/api";

export const ISSUE_STATUS_OPTIONS: ReadonlyArray<{
  value: IssueStatus;
  label: string;
  dotColor: string;
  barClass: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClassName: string;
}> = [
  {
    value: "todo",
    label: "Todo",
    dotColor: "var(--status-todo)",
    barClass: "bg-status-todo",
    icon: Circle,
    iconClassName: "text-status-todo",
  },
  {
    value: "in_progress",
    label: "In Progress",
    dotColor: "var(--status-progress)",
    barClass: "bg-status-progress",
    icon: Clock,
    iconClassName: "text-status-progress",
  },
  {
    value: "in_review",
    label: "In Review",
    dotColor: "var(--status-review)",
    barClass: "bg-status-review",
    icon: Eye,
    iconClassName: "text-status-review",
  },
  {
    value: "done",
    label: "Done",
    dotColor: "var(--status-done)",
    barClass: "bg-status-done",
    icon: CheckCircle2,
    iconClassName: "text-status-done",
  },
];

export const ISSUE_PRIORITY_OPTIONS: ReadonlyArray<{
  value: IssuePriority;
  label: string;
  rank: number;
  dotColor: string;
  barClass: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClassName: string;
}> = [
  {
    value: "low",
    label: "Low",
    rank: 1,
    dotColor: "var(--priority-low)",
    barClass: "bg-priority-low",
    icon: ArrowDown,
    iconClassName: "text-priority-low",
  },
  {
    value: "medium",
    label: "Medium",
    rank: 2,
    dotColor: "var(--priority-medium)",
    barClass: "bg-priority-medium",
    icon: Minus,
    iconClassName: "text-priority-medium",
  },
  {
    value: "high",
    label: "High",
    rank: 3,
    dotColor: "var(--priority-high)",
    barClass: "bg-priority-high",
    icon: SignalHigh,
    iconClassName: "text-priority-high",
  },
  {
    value: "urgent",
    label: "Urgent",
    rank: 4,
    dotColor: "var(--priority-urgent)",
    barClass: "bg-priority-urgent",
    icon: AlertOctagon,
    iconClassName: "text-priority-urgent",
  },
];

export const ISSUE_TYPE_OPTIONS: ReadonlyArray<{
  value: IssueType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClassName: string;
}> = [
  {
    value: "task",
    label: "Task",
    icon: CheckSquare,
    iconClassName: "text-muted-foreground",
  },
  {
    value: "bug",
    label: "Bug",
    icon: Bug,
    iconClassName: "text-priority-urgent",
  },
];

export const PRIORITY_RANK: Record<IssuePriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "";
  const diffSeconds = Math.floor((Date.now() - ts) / 1000);
  if (diffSeconds < 60) return "just now";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return formatShortDate(iso);
}
