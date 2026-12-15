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
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  processing: {
    label: "Processing",
    icon: Loader2,
    badgeClass:
      "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
    iconClass: "animate-spin",
  },
  indexed: {
    label: "Indexed",
    icon: CheckCircle2,
    badgeClass:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  failed: {
    label: "Failed",
    icon: AlertCircle,
    badgeClass:
      "border-destructive/40 bg-destructive/10 text-destructive",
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
