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
      "border-border bg-muted/60 text-muted-foreground",
  },
  in_progress: {
    label: "In Progress",
    icon: Clock,
    className:
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  in_review: {
    label: "In Review",
    icon: Eye,
    className:
      "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  },
  done: {
    label: "Done",
    icon: CheckCircle2,
    className:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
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
