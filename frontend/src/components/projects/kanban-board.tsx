"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { MessageSquare, Plus } from "lucide-react";

import { ISSUE_STATUS_OPTIONS } from "@/components/issues/issue-constants";
import { IssueTypeBadge } from "@/components/issues/issue-type-badge";
import { PriorityIndicator } from "@/components/issues/priority-indicator";
import { getMonogram } from "@/components/layout/navigation-config";
import { AppSelect, type AppSelectOption } from "@/components/ui/app-select";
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

  const statusSelectOptions = useMemo<AppSelectOption<IssueStatus>[]>(
    () =>
      ISSUE_STATUS_OPTIONS.map((opt) => ({
        value: opt.value,
        label: opt.label,
        dotColor: opt.dotColor,
      })),
    [],
  );

  if (isLoading) {
    return (
      <div className="flex gap-3 overflow-x-auto pb-2 lg:grid lg:grid-cols-4">
        {ISSUE_STATUS_OPTIONS.map((col) => (
          <div
            key={col.value}
            className="min-w-[272px] shrink-0 space-y-2.5 rounded-lg border border-border bg-surface-sidebar/60 p-2.5 lg:min-w-0"
          >
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-24 w-full rounded-lg" />
            <Skeleton className="h-24 w-full rounded-lg" />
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
              "flex min-h-[360px] min-w-[280px] shrink-0 snap-start flex-col rounded-lg border border-border bg-surface-sidebar/65 p-2.5 transition-[border-color,background-color,box-shadow] duration-150 lg:min-w-0",
              isDropTarget &&
                "border-brand-border bg-brand-soft/50 ring-1 ring-brand/40",
            )}
          >
            {/* Compact Linear-inspired column header */}
            <div className="mb-2.5 flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: column.dotColor }}
                  aria-hidden="true"
                />
                <h2 className="text-xs font-semibold text-foreground">
                  {column.label}
                </h2>
                <span className="rounded-full bg-surface-sunken px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground tabular-nums">
                  {columnIssues.length}
                </span>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Add issue to ${column.label}`}
                title={`Add issue to ${column.label}`}
                onClick={() => onCreateInColumn(column.value)}
                className="text-muted-foreground hover:text-foreground"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>

            <div className="flex flex-1 flex-col gap-2">
              {columnIssues.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-md border border-dashed border-border/90 p-4 text-center">
                  <p className="text-xs text-muted-foreground">
                    No issues in {column.label}
                  </p>
                  <button
                    type="button"
                    onClick={() => onCreateInColumn(column.value)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    Add issue
                  </button>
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
                        "cursor-grab rounded-lg border border-border bg-card p-3 transition-[border-color,box-shadow,opacity] duration-150 hover:border-foreground/20 active:cursor-grabbing",
                        draggedIssueId === issue.id &&
                          "opacity-45 shadow-[var(--shadow-overlay)]",
                        isUpdating && "opacity-75",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={detailHref}
                          draggable={false}
                          className="font-mono text-[11px] font-medium text-muted-foreground tabular-nums hover:text-foreground hover:underline"
                        >
                          {issue.issue_key}
                        </Link>
                        <IssueTypeBadge type={issue.type} />
                      </div>

                      <h3 className="mt-1.5 line-clamp-2 text-[13px] leading-snug font-medium text-foreground">
                        <Link
                          href={detailHref}
                          draggable={false}
                          className="hover:text-brand hover:underline focus-visible:outline-none"
                        >
                          {issue.title}
                        </Link>
                      </h3>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <PriorityIndicator
                            priority={issue.priority}
                            showLabel={false}
                          />
                          {issue.comment_count > 0 ? (
                            <span className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground tabular-nums">
                              <MessageSquare
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                              {issue.comment_count}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <AppSelect<IssueStatus>
                            ariaLabel={`Status for ${issue.issue_key}`}
                            value={issue.status}
                            disabled={isUpdating}
                            size="xs"
                            triggerVariant="subtle"
                            align="end"
                            options={statusSelectOptions}
                            onValueChange={(next) => {
                              if (next !== issue.status) {
                                onStatusChange(issue, next);
                              }
                            }}
                          />

                          {issue.assignee ? (
                            <span
                              title={`Assigned to ${issue.assignee.full_name}`}
                              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border bg-secondary font-mono text-[9px] font-semibold text-secondary-foreground"
                            >
                              {getMonogram(issue.assignee.full_name, "?")}
                            </span>
                          ) : (
                            <span
                              title="Unassigned"
                              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-dashed border-border text-[9px] text-muted-foreground"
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
