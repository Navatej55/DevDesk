import { Bug, CheckSquare } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { IssueType } from "@/types/api";

interface TypeConfig {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  className: string;
}

const TYPE_MAP: Record<IssueType, TypeConfig> = {
  task: {
    label: "Task",
    icon: CheckSquare,
    className: "border-border bg-secondary/70 text-secondary-foreground",
  },
  bug: {
    label: "Bug",
    icon: Bug,
    className:
      "border-priority-urgent-border bg-priority-urgent-soft text-priority-urgent",
  },
};

interface IssueTypeBadgeProps {
  type: IssueType;
  className?: string;
}

export function IssueTypeBadge({ type, className }: IssueTypeBadgeProps) {
  const config = TYPE_MAP[type];
  const Icon = config.icon;

  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        config.className,
        className,
      )}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{config.label}</span>
    </Badge>
  );
}
