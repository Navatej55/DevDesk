"use client";

import { AlertCircle, CheckCircle2, Clock, Loader2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { DocumentStatus } from "@/features/knowledge/types/document";

interface DocumentStatusBadgeProps {
  status: DocumentStatus;
  className?: string;
}

const STATUS_META: Record<
  DocumentStatus,
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeClass: string;
    iconClass?: string;
  }
> = {
  pending: {
    label: "Pending",
    icon: Clock,
    badgeClass:
      "border-status-progress-border bg-status-progress-soft text-status-progress",
  },
  processing: {
    label: "Processing",
    icon: Loader2,
    badgeClass:
      "border-status-review-border bg-status-review-soft text-status-review",
    iconClass: "animate-spin",
  },
  indexed: {
    label: "Indexed",
    icon: CheckCircle2,
    badgeClass:
      "border-status-done-border bg-status-done-soft text-status-done",
  },
  failed: {
    label: "Failed",
    icon: AlertCircle,
    badgeClass:
      "border-priority-urgent-border bg-priority-urgent-soft text-priority-urgent",
  },
};

export function DocumentStatusBadge({
  status,
  className = "",
}: DocumentStatusBadgeProps) {
  const meta = STATUS_META[status] ?? STATUS_META.pending;
  const Icon = meta.icon;

  return (
    <Badge
      variant="outline"
      className={`gap-1.5 font-medium ${meta.badgeClass} ${className}`}
    >
      <Icon
        className={`h-3 w-3 shrink-0 ${meta.iconClass ?? ""}`}
        aria-hidden="true"
      />
      <span>{meta.label}</span>
    </Badge>
  );
}
