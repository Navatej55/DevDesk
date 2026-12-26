import { AlertOctagon, ArrowDown, Minus, SignalHigh } from "lucide-react";

import { cn } from "@/lib/utils";
import type { IssuePriority } from "@/types/api";

interface PriorityConfig {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  className: string;
}

const PRIORITY_MAP: Record<IssuePriority, PriorityConfig> = {
  low: {
    label: "Low",
    icon: ArrowDown,
    className: "text-priority-low",
  },
  medium: {
    label: "Medium",
    icon: Minus,
    className: "text-priority-medium",
  },
  high: {
    label: "High",
    icon: SignalHigh,
    className: "text-priority-high",
  },
  urgent: {
    label: "Urgent",
    icon: AlertOctagon,
    className: "text-priority-urgent",
  },
};

interface PriorityIndicatorProps {
  priority: IssuePriority;
  showLabel?: boolean;
  className?: string;
}

export function PriorityIndicator({
  priority,
  showLabel = true,
  className,
}: PriorityIndicatorProps) {
  const config = PRIORITY_MAP[priority];
  const Icon = config.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap",
        config.className,
        className,
      )}
      aria-label={`Priority: ${config.label}`}
      title={`Priority: ${config.label}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {showLabel ? <span>{config.label}</span> : null}
    </span>
  );
}
