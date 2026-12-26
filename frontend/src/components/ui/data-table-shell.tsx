import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface DataTableShellProps {
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

export function DataTableShell({
  children,
  footer,
  className,
}: DataTableShellProps) {
  return (
    <div className={cn("space-y-3", className)}>
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {children}
      </div>
      {footer}
    </div>
  );
}

interface PaginationBarProps {
  total: number;
  limit: number;
  offset: number;
  itemLabel?: string;
  onPageChange: (nextOffset: number) => void;
  className?: string;
}

export function PaginationBar({
  total,
  limit,
  offset,
  itemLabel = "items",
  onPageChange,
  className,
}: PaginationBarProps) {
  if (total <= 0) {
    return null;
  }

  const start = offset + 1;
  const end = Math.min(offset + limit, total);
  const hasPrev = offset > 0;
  const hasNext = offset + limit < total;

  return (
    <div
      className={cn(
        "flex flex-col gap-2 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <p className="tabular-nums">
        Showing{" "}
        <span className="font-medium text-foreground">
          {start}–{end}
        </span>{" "}
        of <span className="font-medium text-foreground">{total}</span>{" "}
        {itemLabel}
      </p>

      {total > limit ? (
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!hasPrev}
            onClick={() => onPageChange(Math.max(0, offset - limit))}
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Previous
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!hasNext}
            onClick={() => onPageChange(offset + limit)}
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
