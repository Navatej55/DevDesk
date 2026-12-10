"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";

import { ISSUE_STATUS_OPTIONS } from "@/components/issues/issue-constants";
import { IssueTypeBadge } from "@/components/issues/issue-type-badge";
import { PriorityIndicator } from "@/components/issues/priority-indicator";
import { StatusBadge } from "@/components/issues/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { Issue, IssueStatus } from "@/types/api";

interface KanbanBoardProps {
  issues: Issue[];
  isLoading: boolean;
  updatingIssueId?: string | null;
  returnTo?: string;
  onStatusChange: (issue: Issue, nextStatus: IssueStatus) => void;
  onCreateInColumn: (status: IssueStatus) => void;
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function KanbanBoard({
  issues,
  isLoading,
  updatingIssueId,
  returnTo,
  onStatusChange,
  onCreateInColumn,
}: KanbanBoardProps) {
  const [draggedIssueId, setDraggedIssueId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<IssueStatus | null>(
    null,
  );

  if (isLoading) {
    return (
      <div className="flex gap-3 overflow-x-auto pb-2 lg:grid lg:grid-cols-4">
        {ISSUE_STATUS_OPTIONS.map((col) => (
          <div
            key={col.value}
            className="min-w-[272px] shrink-0 space-y-2.5 rounded-lg border bg-muted/20 p-3 lg:min-w-0"
          >
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3 lg:grid lg:grid-cols-4 lg:overflow-visible"
      aria-label="Project Kanban board"
    >
      {ISSUE_STATUS_OPTIONS.map((column) => {
        const columnIssues = issues.filter(
          (issue) => issue.status === column.value,
        );
        const isDropTarget = dragOverStatus === column.value;

        return (
          <section
            key={column.value}
            aria-label={`${column.label} column`}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (dragOverStatus !== column.value) {
                setDragOverStatus(column.value);
              }
            }}
            onDragLeave={(e) => {
              if (
                dragOverStatus === column.value &&
                !e.currentTarget.contains(e.relatedTarget as Node)
              ) {
                setDragOverStatus(null);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverStatus(null);
              const droppedId =
                e.dataTransfer.getData("text/plain") || draggedIssueId;
              setDraggedIssueId(null);
              if (!droppedId) return;
              const target = issues.find((item) => item.id === droppedId);
              if (target && target.status !== column.value) {
                onStatusChange(target, column.value);
              }
            }}
            className={cn(
              "flex min-h-[320px] min-w-[276px] shrink-0 snap-start flex-col rounded-lg border bg-muted/20 p-2.5 transition-colors lg:min-w-0",
              isDropTarget && "border-primary/60 bg-primary/5 ring-1 ring-primary/30",
            )}
          >
            <div className="mb-2.5 flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <StatusBadge status={column.value} />
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  {columnIssues.length}
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Add issue to ${column.label}`}
                title={`Add issue to ${column.label}`}
                onClick={() => onCreateInColumn(column.value)}
                className="h-6 w-6 text-muted-foreground hover:text-foreground"
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>

            <div className="flex flex-1 flex-col gap-2">
              {columnIssues.length === 0 ? (
                <div className="flex flex-1 items-center justify-center rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                  No issues in {column.label}
                </div>
              ) : (
                columnIssues.map((issue) => {
                  const isUpdating = updatingIssueId === issue.id;
                  const detailHref = returnTo
                    ? `/issues/${issue.id}?from=${encodeURIComponent(returnTo)}`
                    : `/issues/${issue.id}`;
                  return (
                    <article
                      key={issue.id}
                      draggable
                      onDragStart={(e) => {
                        setDraggedIssueId(issue.id);
                        e.dataTransfer.setData("text/plain", issue.id);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => {
                        setDraggedIssueId(null);
                        setDragOverStatus(null);
                      }}
                      className={cn(
                        "cursor-grab rounded-md border bg-card p-3 shadow-2xs transition-colors hover:border-foreground/25 active:cursor-grabbing",
                        draggedIssueId === issue.id && "opacity-50",
                        isUpdating && "opacity-75",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={detailHref}
                          draggable={false}
                          className="font-mono text-[11px] font-medium text-muted-foreground hover:text-foreground hover:underline"
                        >
                          {issue.issue_key}
                        </Link>
                        <IssueTypeBadge type={issue.type} />
                      </div>

                      <h3 className="mt-1.5 line-clamp-2 text-sm font-medium leading-snug">
                        <Link
                          href={detailHref}
                          draggable={false}
                          className="hover:underline focus:outline-none"
                        >
                          {issue.title}
                        </Link>
                      </h3>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <PriorityIndicator
                          priority={issue.priority}
                          showLabel={false}
                        />

                        <div className="flex items-center gap-2">
                          <select
                            aria-label={`Status for ${issue.issue_key}`}
                            value={issue.status}
                            disabled={isUpdating}
                            onChange={(e) => {
                              const next = e.target.value as IssueStatus;
                              if (next !== issue.status) {
                                onStatusChange(issue, next);
                              }
                            }}
                            className="h-6 rounded border bg-background px-1.5 text-[11px] text-muted-foreground focus:ring-1 focus:ring-ring focus:outline-none"
                          >
                            {ISSUE_STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>

                          {issue.assignee ? (
                            <span
                              title={`Assigned to ${issue.assignee.full_name}`}
                              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary text-[10px] font-semibold text-secondary-foreground"
                            >
                              {getInitials(issue.assignee.full_name)}
                            </span>
                          ) : (
                            <span
                              title="Unassigned"
                              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-dashed text-[10px] text-muted-foreground"
                            >
                              —
                            </span>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
