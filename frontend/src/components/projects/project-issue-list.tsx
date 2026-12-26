"use client";

import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  CircleDot,
  MessageSquare,
  Plus,
} from "lucide-react";

import { InlineStatusSelect } from "@/components/issues/inline-status-select";
import { formatShortDate } from "@/components/issues/issue-constants";
import { IssueTypeBadge } from "@/components/issues/issue-type-badge";
import { PriorityIndicator } from "@/components/issues/priority-indicator";
import { getMonogram } from "@/components/layout/navigation-config";
import { Button } from "@/components/ui/button";
import { DataTableShell, PaginationBar } from "@/components/ui/data-table-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/state-blocks";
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
      <ArrowUp className="ml-1 inline h-3 w-3 text-brand" />
    ) : (
      <ArrowDown className="ml-1 inline h-3 w-3 text-brand" />
    );
  };

  if (isLoading) {
    return (
      <DataTableShell>
        <div className="divide-y divide-border">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-4 px-4 py-2.5">
              <Skeleton className="h-4 w-14 shrink-0" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="hidden h-4 w-20 md:block" />
            </div>
          ))}
        </div>
      </DataTableShell>
    );
  }

  if (issues.length === 0) {
    return (
      <EmptyState
        icon={CircleDot}
        title={
          hasActiveFilters
            ? "No issues match the current filters"
            : "No issues in this project yet"
        }
        description={
          hasActiveFilters
            ? "Try adjusting or clearing your search and filter criteria."
            : "Create the first task or bug to start tracking work."
        }
        action={
          hasActiveFilters ? (
            <Button variant="outline" size="sm" onClick={onClearFilters}>
              Clear filters
            </Button>
          ) : (
            <Button size="sm" onClick={onCreateIssue}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New Issue
            </Button>
          )
        }
      />
    );
  }

  return (
    <DataTableShell
      footer={
        <PaginationBar
          total={total}
          limit={limit}
          offset={offset}
          itemLabel={total === 1 ? "issue" : "issues"}
          onPageChange={onPageChange}
        />
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-border bg-surface-sunken/55 text-xs font-medium text-muted-foreground">
              <th className="px-3.5 py-2 font-medium">
                <button
                  type="button"
                  onClick={() => onSortChange("issue_number")}
                  className="inline-flex items-center transition-colors hover:text-foreground"
                >
                  Key
                  {renderSortIcon("issue_number")}
                </button>
              </th>
              <th className="px-3.5 py-2 font-medium">
                <button
                  type="button"
                  onClick={() => onSortChange("title")}
                  className="inline-flex items-center transition-colors hover:text-foreground"
                >
                  Title
                  {renderSortIcon("title")}
                </button>
              </th>
              <th className="px-3.5 py-2 font-medium">Type</th>
              <th className="px-3.5 py-2 font-medium">
                <button
                  type="button"
                  onClick={() => onSortChange("status")}
                  className="inline-flex items-center transition-colors hover:text-foreground"
                >
                  Status
                  {renderSortIcon("status")}
                </button>
              </th>
              <th className="px-3.5 py-2 font-medium">
                <button
                  type="button"
                  onClick={() => onSortChange("priority")}
                  className="inline-flex items-center transition-colors hover:text-foreground"
                >
                  Priority
                  {renderSortIcon("priority")}
                </button>
              </th>
              <th className="px-3.5 py-2 font-medium">Assignee</th>
              <th className="hidden px-3.5 py-2 text-right font-medium lg:table-cell">
                <button
                  type="button"
                  onClick={() => onSortChange("created_at")}
                  className="inline-flex items-center transition-colors hover:text-foreground"
                >
                  Created
                  {renderSortIcon("created_at")}
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {issues.map((issue) => {
              const isUpdating = updatingIssueId === issue.id;
              const detailHref = returnTo
                ? `/issues/${issue.id}?from=${encodeURIComponent(returnTo)}`
                : `/issues/${issue.id}`;
              return (
                <tr
                  key={issue.id}
                  className="transition-colors hover:bg-accent/40"
                >
                  <td className="px-3.5 py-2 font-mono text-xs whitespace-nowrap tabular-nums">
                    <Link
                      href={detailHref}
                      className="text-muted-foreground hover:text-foreground hover:underline"
                    >
                      {issue.issue_key}
                    </Link>
                  </td>
                  <td className="min-w-[200px] px-3.5 py-2">
                    <Link
                      href={detailHref}
                      className="flex items-center gap-2 font-medium text-foreground hover:text-brand hover:underline"
                    >
                      <span className="line-clamp-1">{issue.title}</span>
                      {issue.comment_count > 0 ? (
                        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-normal text-muted-foreground tabular-nums">
                          <MessageSquare className="h-3 w-3" />
                          {issue.comment_count}
                        </span>
                      ) : null}
                    </Link>
                  </td>
                  <td className="px-3.5 py-2">
                    <IssueTypeBadge type={issue.type} />
                  </td>
                  <td className="px-3.5 py-2">
                    <InlineStatusSelect
                      status={issue.status}
                      issueKey={issue.issue_key}
                      disabled={isUpdating}
                      onChange={(next) => onStatusChange(issue, next)}
                    />
                  </td>
                  <td className="px-3.5 py-2">
                    <PriorityIndicator priority={issue.priority} />
                  </td>
                  <td className="px-3.5 py-2 text-xs whitespace-nowrap">
                    {issue.assignee ? (
                      <span className="inline-flex items-center gap-1.5 text-foreground/90">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border bg-secondary font-mono text-[9px] font-semibold text-secondary-foreground">
                          {getMonogram(issue.assignee.full_name, "?")}
                        </span>
                        <span className="max-w-[130px] truncate">
                          {issue.assignee.full_name}
                        </span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Unassigned</span>
                    )}
                  </td>
                  <td className="hidden px-3.5 py-2 text-right text-xs text-muted-foreground whitespace-nowrap tabular-nums lg:table-cell">
                    {formatShortDate(issue.created_at)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </DataTableShell>
  );
}
