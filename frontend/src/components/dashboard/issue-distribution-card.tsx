"use client";

import {
  ISSUE_PRIORITY_OPTIONS,
  ISSUE_STATUS_OPTIONS,
} from "@/components/issues/issue-constants";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/state-blocks";
import { cn } from "@/lib/utils";
import type { Issue } from "@/types/api";

interface IssueDistributionCardProps {
  issues: Issue[];
  totalCount: number;
  isLoading: boolean;
}

interface SegmentRowProps {
  title: string;
  total: number;
  segments: ReadonlyArray<{
    key: string;
    label: string;
    count: number;
    pct: number;
    barClass: string;
    dotColor: string;
  }>;
}

function SegmentedBreakdown({ title, total, segments }: SegmentRowProps) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-foreground">{title}</span>
        <span className="text-[11px] text-muted-foreground tabular-nums">
          {total} tracked
        </span>
      </div>

      {/* Single stacked horizontal track using semantic tokens */}
      <div
        role="img"
        aria-label={`${title}: ${segments.map((s) => `${s.label} ${s.count}`).join(", ")}`}
        className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-surface-sunken"
      >
        {segments.map((seg) =>
          seg.count > 0 ? (
            <div
              key={seg.key}
              title={`${seg.label}: ${seg.count} (${seg.pct}%)`}
              className={cn(
                "h-full transition-[width] duration-300 first:rounded-l-full last:rounded-r-full",
                seg.barClass,
              )}
              style={{ width: `${(seg.count / total) * 100}%` }}
            />
          ) : null,
        )}
      </div>

      {/* Compact legend */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
        {segments.map((seg) => (
          <div
            key={seg.key}
            className="flex items-center justify-between gap-2 text-xs"
          >
            <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: seg.dotColor }}
                aria-hidden="true"
              />
              <span className="truncate">{seg.label}</span>
            </span>
            <span className="shrink-0 font-medium text-foreground tabular-nums">
              {seg.count}
              <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                {seg.pct}%
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function IssueDistributionCard({
  issues,
  totalCount,
  isLoading,
}: IssueDistributionCardProps) {
  const sampleSize = issues.length;
  const isTruncated = totalCount > sampleSize;

  const statusSegments = ISSUE_STATUS_OPTIONS.map((opt) => {
    const count = issues.filter((item) => item.status === opt.value).length;
    return {
      key: opt.value,
      label: opt.label,
      count,
      pct: sampleSize > 0 ? Math.round((count / sampleSize) * 100) : 0,
      barClass: opt.barClass,
      dotColor: opt.dotColor,
    };
  });

  const prioritySegments = ISSUE_PRIORITY_OPTIONS.map((opt) => {
    const count = issues.filter((item) => item.priority === opt.value).length;
    return {
      key: opt.value,
      label: opt.label,
      count,
      pct: sampleSize > 0 ? Math.round((count / sampleSize) * 100) : 0,
      barClass: opt.barClass,
      dotColor: opt.dotColor,
    };
  });

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle>Issue Breakdown</CardTitle>
        <CardDescription>
          {isTruncated
            ? `Across latest ${sampleSize} of ${totalCount} issues`
            : "Status and priority distribution"}
        </CardDescription>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-16 w-full rounded-md" />
            <Skeleton className="h-16 w-full rounded-md" />
          </div>
        ) : sampleSize === 0 ? (
          <EmptyState
            compact
            title="No issue data yet"
            description="Create an issue to see status and priority distribution."
          />
        ) : (
          <div className="space-y-5">
            <SegmentedBreakdown
              title="By Status"
              total={sampleSize}
              segments={statusSegments}
            />
            <div className="border-t border-border pt-4">
              <SegmentedBreakdown
                title="By Priority"
                total={sampleSize}
                segments={prioritySegments}
              />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
