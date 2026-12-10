"use client";

import { Search, X } from "lucide-react";

import {
  ISSUE_PRIORITY_OPTIONS,
  ISSUE_STATUS_OPTIONS,
  ISSUE_TYPE_OPTIONS,
} from "@/components/issues/issue-constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type {
  IssueFilterParams,
  IssuePriority,
  IssueStatus,
  IssueType,
  OrganizationMember,
  Project,
} from "@/types/api";

interface IssueFiltersBarProps {
  filters: IssueFilterParams;
  onChange: (next: IssueFilterParams) => void;
  projects?: Project[];
  members?: OrganizationMember[];
  showProjectFilter?: boolean;
  showAssigneeFilter?: boolean;
}

export function IssueFiltersBar({
  filters,
  onChange,
  projects,
  members,
  showProjectFilter = false,
  showAssigneeFilter = true,
}: IssueFiltersBarProps) {
  const hasActiveFilters = Boolean(
    filters.q ||
      filters.status ||
      filters.priority ||
      filters.type ||
      (showProjectFilter && filters.project_id) ||
      (showAssigneeFilter && filters.assignee_id),
  );

  const handleClear = () => {
    onChange({
      ...filters,
      q: undefined,
      status: undefined,
      priority: undefined,
      type: undefined,
      project_id: showProjectFilter ? undefined : filters.project_id,
      assignee_id: showAssigneeFilter ? undefined : filters.assignee_id,
      offset: 0,
    });
  };

  return (
    <div
      role="search"
      aria-label="Filter issues"
      className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between"
    >
      <div className="relative flex-1 lg:max-w-xs">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          aria-label="Search issues by title or description"
          placeholder="Search issues..."
          value={filters.q ?? ""}
          onChange={(e) =>
            onChange({
              ...filters,
              q: e.target.value || undefined,
              offset: 0,
            })
          }
          className="h-8 pl-8 text-sm"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {showProjectFilter && projects ? (
          <select
            aria-label="Filter by project"
            value={filters.project_id ?? ""}
            onChange={(e) =>
              onChange({
                ...filters,
                project_id: e.target.value || undefined,
                offset: 0,
              })
            }
            className="h-8 rounded-md border bg-background px-2.5 text-xs focus:ring-1 focus:ring-ring focus:outline-none"
          >
            <option value="">All projects</option>
            {projects.map((proj) => (
              <option key={proj.id} value={proj.id}>
                {proj.key} — {proj.name}
              </option>
            ))}
          </select>
        ) : null}

        <select
          aria-label="Filter by status"
          value={filters.status ?? ""}
          onChange={(e) =>
            onChange({
              ...filters,
              status: (e.target.value as IssueStatus) || undefined,
              offset: 0,
            })
          }
          className="h-8 rounded-md border bg-background px-2.5 text-xs focus:ring-1 focus:ring-ring focus:outline-none"
        >
          <option value="">All statuses</option>
          {ISSUE_STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by priority"
          value={filters.priority ?? ""}
          onChange={(e) =>
            onChange({
              ...filters,
              priority: (e.target.value as IssuePriority) || undefined,
              offset: 0,
            })
          }
          className="h-8 rounded-md border bg-background px-2.5 text-xs focus:ring-1 focus:ring-ring focus:outline-none"
        >
          <option value="">All priorities</option>
          {ISSUE_PRIORITY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by type"
          value={filters.type ?? ""}
          onChange={(e) =>
            onChange({
              ...filters,
              type: (e.target.value as IssueType) || undefined,
              offset: 0,
            })
          }
          className="h-8 rounded-md border bg-background px-2.5 text-xs focus:ring-1 focus:ring-ring focus:outline-none"
        >
          <option value="">All types</option>
          {ISSUE_TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {showAssigneeFilter && members ? (
          <select
            aria-label="Filter by assignee"
            value={filters.assignee_id ?? ""}
            onChange={(e) =>
              onChange({
                ...filters,
                assignee_id: e.target.value || undefined,
                offset: 0,
              })
            }
            className="h-8 rounded-md border bg-background px-2.5 text-xs focus:ring-1 focus:ring-ring focus:outline-none"
          >
            <option value="">All assignees</option>
            {members.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {member.full_name}
              </option>
            ))}
          </select>
        ) : null}

        {hasActiveFilters ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleClear}
            className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <X className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </Button>
        ) : null}
      </div>
    </div>
  );
}
