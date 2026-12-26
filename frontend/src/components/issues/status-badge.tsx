import { CheckCircle2, Circle, Clock, Eye } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { IssueStatus } from "@/types/api";

interface StatusConfig {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  className: string;
}

const STATUS_MAP: Record<IssueStatus, StatusConfig> = {
  todo: {
    label: "Todo",
    icon: Circle,
    className:
      "border-status-todo-border bg-status-todo-soft text-status-todo",
  },
  in_progress: {
    label: "In Progress",
    icon: Clock,
    className:
      "border-status-progress-border bg-status-progress-soft text-status-progress",
  },
  in_review: {
    label: "In Review",
    icon: Eye,
    className:
      "border-status-review-border bg-status-review-soft text-status-review",
  },
  done: {
    label: "Done",
    icon: CheckCircle2,
    className:
      "border-status-done-border bg-status-done-soft text-status-done",
  },
};

interface StatusBadgeProps {
  status: IssueStatus;
  className?: string;
  children?: React.ReactNode;
}

export function StatusBadge({ status, className, children }: StatusBadgeProps) {
  const config = STATUS_MAP[status];
  const Icon = config.icon;

  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1.5 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        config.className,
        className,
      )}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{config.label}</span>
      {children}
    </Badge>
  );
}
