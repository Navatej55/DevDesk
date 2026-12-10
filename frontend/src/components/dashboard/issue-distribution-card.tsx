"use client";

import {
  ISSUE_PRIORITY_OPTIONS,
  ISSUE_STATUS_OPTIONS,
} from "@/components/issues/issue-constants";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { Issue, IssuePriority, IssueStatus } from "@/types/api";

interface IssueDistributionCardProps {
  issues: Issue[];
  totalCount: number;
  isLoading: boolean;
}

const STATUS_BAR_COLORS: Record<IssueStatus, string> = {
  todo: "bg-muted-foreground/50",
  in_progress: "bg-amber-500",
  in_review: "bg-blue-500",
  done: "bg-emerald-500",
};

const PRIORITY_BAR_COLORS: Record<IssuePriority, string> = {
  low: "bg-muted-foreground/45",
  medium: "bg-sky-500/80",
  high: "bg-amber-500",
  urgent: "bg-destructive",
};

export function IssueDistributionCard({
  issues,
  totalCount,
  isLoading,
}: IssueDistributionCardProps) {
  const sampleSize = issues.length;
  const isTruncated = totalCount > sampleSize;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Issue Breakdown</CardTitle>
        <CardDescription>
          {isTruncated
            ? `Status and priority distribution across latest ${sampleSize} of ${totalCount} issues`
            : "Status and priority distribution across workspace issues"}
        </CardDescription>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <div className="grid gap-6 md:grid-cols-2">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : sampleSize === 0 ? (
          <div className="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
            Create an issue to see status and priority breakdowns.
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-3">
              <p className="text-xs font-medium text-muted-foreground">
                By Status
              </p>
              <div className="space-y-2.5">
                {ISSUE_STATUS_OPTIONS.map((opt) => {
                  const count = issues.filter(
                    (item) => item.status === opt.value,
                  ).length;
                  const pct = Math.round((count / sampleSize) * 100);
                  return (
                    <div key={opt.value} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span>{opt.label}</span>
                        <span className="font-medium tabular-nums">
                          {count}{" "}
                          <span className="text-muted-foreground">
                            ({pct}%)
                          </span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full transition-all ${STATUS_BAR_COLORS[opt.value]}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-medium text-muted-foreground">
                By Priority
              </p>
              <div className="space-y-2.5">
                {ISSUE_PRIORITY_OPTIONS.map((opt) => {
                  const count = issues.filter(
                    (item) => item.priority === opt.value,
                  ).length;
                  const pct = Math.round((count / sampleSize) * 100);
                  return (
                    <div key={opt.value} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span>{opt.label}</span>
                        <span className="font-medium tabular-nums">
                          {count}{" "}
                          <span className="text-muted-foreground">
                            ({pct}%)
                          </span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full transition-all ${PRIORITY_BAR_COLORS[opt.value]}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
