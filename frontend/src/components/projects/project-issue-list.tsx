"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Plus } from "lucide-react";

import { InlineStatusSelect } from "@/components/issues/inline-status-select";
import { IssueTypeBadge } from "@/components/issues/issue-type-badge";
import { PriorityIndicator } from "@/components/issues/priority-indicator";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  Issue,
  IssueSortField,
  IssueStatus,
  SortOrder,
} from "@/types/api";

interface ProjectIssueListProps {
  issues: Issue[];
  total: number;
  limit: number;
  offset: number;
  sortBy: IssueSortField;
  sortOrder: SortOrder;
  isLoading: boolean;
  hasActiveFilters: boolean;
  updatingIssueId?: string | null;
  returnTo?: string;
  onSortChange: (field: IssueSortField) => void;
  onPageChange: (nextOffset: number) => void;
  onStatusChange: (issue: Issue, nextStatus: IssueStatus) => void;
  onCreateIssue: () => void;
  onClearFilters: () => void;
}

export function ProjectIssueList({
  issues,
  total,
  limit,
  offset,
  sortBy,
  sortOrder,
  isLoading,
  hasActiveFilters,
  updatingIssueId,
  returnTo,
  onSortChange,
  onPageChange,
  onStatusChange,
  onCreateIssue,
  onClearFilters,
}: ProjectIssueListProps) {
  const renderSortIcon = (field: IssueSortField) => {
    if (sortBy !== field) return null;
    return sortOrder === "asc" ? (
      <ArrowUp className="ml-1 inline h-3 w-3" />
    ) : (
      <ArrowDown className="ml-1 inline h-3 w-3" />
    );
  };

  if (isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-12 w-full rounded-lg" />
        <Skeleton className="h-12 w-full rounded-lg" />
        <Skeleton className="h-12 w-full rounded-lg" />
        <Skeleton className="h-12 w-full rounded-lg" />
      </div>
    );
  }

  if (issues.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
          <p className="text-sm font-medium">
            {hasActiveFilters
              ? "No issues match the current filters"
              : "No issues in this project yet"}
          </p>
          <p className="max-w-sm text-xs text-muted-foreground">
            {hasActiveFilters
              ? "Try adjusting or clearing your search and filter criteria."
              : "Create the first task or bug to start tracking work."}
          </p>
          {hasActiveFilters ? (
            <Button variant="outline" size="sm" onClick={onClearFilters}>
              Clear filters
            </Button>
          ) : (
            <Button size="sm" onClick={onCreateIssue}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              New Issue
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  const start = offset + 1;
  const end = Math.min(offset + issues.length, total);

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full min-w-[600px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              <th className="px-3.5 py-2.5">
                <button
                  type="button"
                  onClick={() => onSortChange("issue_number")}
                  className="inline-flex items-center hover:text-foreground"
                >
                  Key
                  {renderSortIcon("issue_number")}
                </button>
              </th>
              <th className="px-3.5 py-2.5">
                <button
                  type="button"
                  onClick={() => onSortChange("title")}
                  className="inline-flex items-center hover:text-foreground"
                >
                  Title
                  {renderSortIcon("title")}
                </button>
              </th>
              <th className="px-3.5 py-2.5">Type</th>
              <th className="px-3.5 py-2.5">
                <button
                  type="button"
                  onClick={() => onSortChange("status")}
                  className="inline-flex items-center hover:text-foreground"
                >
                  Status
                  {renderSortIcon("status")}
                </button>
              </th>
              <th className="px-3.5 py-2.5">
                <button
                  type="button"
                  onClick={() => onSortChange("priority")}
                  className="inline-flex items-center hover:text-foreground"
                >
                  Priority
                  {renderSortIcon("priority")}
                </button>
              </th>
              <th className="px-3.5 py-2.5">Assignee</th>
              <th className="hidden px-3.5 py-2.5 text-right lg:table-cell">
                <button
                  type="button"
                  onClick={() => onSortChange("created_at")}
                  className="inline-flex items-center hover:text-foreground"
                >
                  Created
                  {renderSortIcon("created_at")}
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {issues.map((issue) => {
              const isUpdating = updatingIssueId === issue.id;
              const detailHref = returnTo
                ? `/issues/${issue.id}?from=${encodeURIComponent(returnTo)}`
                : `/issues/${issue.id}`;
              return (
                <tr
                  key={issue.id}
                  className="transition-colors hover:bg-muted/30"
                >
                  <td className="px-3.5 py-2.5 font-mono text-xs whitespace-nowrap">
                    <Link
                      href={detailHref}
                      className="text-muted-foreground hover:text-foreground hover:underline"
                    >
                      {issue.issue_key}
                    </Link>
                  </td>
                  <td className="min-w-[180px] px-3.5 py-2.5">
                    <Link
                      href={detailHref}
                      className="line-clamp-1 font-medium hover:underline"
                    >
                      {issue.title}
                    </Link>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <IssueTypeBadge type={issue.type} />
                  </td>
                  <td className="px-3.5 py-2.5">
                    <InlineStatusSelect
                      status={issue.status}
                      issueKey={issue.issue_key}
                      disabled={isUpdating}
                      onChange={(next) => onStatusChange(issue, next)}
                    />
                  </td>
                  <td className="px-3.5 py-2.5">
                    <PriorityIndicator priority={issue.priority} />
                  </td>
                  <td className="px-3.5 py-2.5 text-xs text-muted-foreground whitespace-nowrap">
                    {issue.assignee ? issue.assignee.full_name : "Unassigned"}
                  </td>
                  <td className="hidden px-3.5 py-2.5 text-right text-xs text-muted-foreground whitespace-nowrap tabular-nums lg:table-cell">
                    {new Date(issue.created_at).toLocaleDateString()}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {total > limit ? (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Showing {start}–{end} of {total} issues
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={offset === 0}
              onClick={() => onPageChange(Math.max(0, offset - limit))}
            >
              <ChevronLeft className="mr-1 h-3.5 w-3.5" />
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={offset + limit >= total}
              onClick={() => onPageChange(offset + limit)}
            >
              Next
              <ChevronRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
