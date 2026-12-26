"use client";

import { useId, useMemo } from "react";
import { Search, X } from "lucide-react";

import {
  ISSUE_PRIORITY_OPTIONS,
  ISSUE_STATUS_OPTIONS,
  ISSUE_TYPE_OPTIONS,
} from "@/components/issues/issue-constants";
import { AppSelect, type AppSelectOption } from "@/components/ui/app-select";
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
  const uid = useId();
  const hasActiveFilters = Boolean(
    filters.q ||
      filters.status ||
      filters.priority ||
      filters.type ||
      (showProjectFilter && filters.project_id) ||
      (showAssigneeFilter && filters.assignee_id),
  );

  const projectOptions = useMemo<AppSelectOption[]>(
    () => [
      { value: "", label: "All projects" },
      ...(projects ?? []).map((proj) => ({
        value: proj.id,
        label: `${proj.key} — ${proj.name}`,
      })),
    ],
    [projects],
  );

  const statusOptions = useMemo<AppSelectOption[]>(
    () => [
      { value: "", label: "All statuses" },
      ...ISSUE_STATUS_OPTIONS.map((opt) => ({
        value: opt.value,
        label: opt.label,
        dotColor: opt.dotColor,
      })),
    ],
    [],
  );

  const priorityOptions = useMemo<AppSelectOption[]>(
    () => [
      { value: "", label: "All priorities" },
      ...ISSUE_PRIORITY_OPTIONS.map((opt) => ({
        value: opt.value,
        label: opt.label,
        icon: opt.icon,
        iconClassName: opt.iconClassName,
      })),
    ],
    [],
  );

  const typeOptions = useMemo<AppSelectOption[]>(
    () => [
      { value: "", label: "All types" },
      ...ISSUE_TYPE_OPTIONS.map((opt) => ({
        value: opt.value,
        label: opt.label,
        icon: opt.icon,
        iconClassName: opt.iconClassName,
      })),
    ],
    [],
  );

  const assigneeOptions = useMemo<AppSelectOption[]>(
    () => [
      { value: "", label: "All assignees" },
      ...(members ?? []).map((member) => ({
        value: member.user_id,
        label: member.full_name,
      })),
    ],
    [members],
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
      className="flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between"
    >
      <div className="relative flex-1 xl:max-w-xs">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          id={`${uid}-search`}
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
          className="h-8 pl-8 text-[13px]"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {showProjectFilter && projects ? (
          <AppSelect
            id={`${uid}-project`}
            ariaLabel="Filter by project"
            value={filters.project_id ?? ""}
            onValueChange={(next) =>
              onChange({
                ...filters,
                project_id: next || undefined,
                offset: 0,
              })
            }
            options={projectOptions}
          />
        ) : null}

        <AppSelect
          id={`${uid}-status`}
          ariaLabel="Filter by status"
          value={filters.status ?? ""}
          onValueChange={(next) =>
            onChange({
              ...filters,
              status: (next as IssueStatus) || undefined,
              offset: 0,
            })
          }
          options={statusOptions}
        />

        <AppSelect
          id={`${uid}-priority`}
          ariaLabel="Filter by priority"
          value={filters.priority ?? ""}
          onValueChange={(next) =>
            onChange({
              ...filters,
              priority: (next as IssuePriority) || undefined,
              offset: 0,
            })
          }
          options={priorityOptions}
        />

        <AppSelect
          id={`${uid}-type`}
          ariaLabel="Filter by type"
          value={filters.type ?? ""}
          onValueChange={(next) =>
            onChange({
              ...filters,
              type: (next as IssueType) || undefined,
              offset: 0,
            })
          }
          options={typeOptions}
        />

        {showAssigneeFilter && members ? (
          <AppSelect
            id={`${uid}-assignee`}
            ariaLabel="Filter by assignee"
            value={filters.assignee_id ?? ""}
            onValueChange={(next) =>
              onChange({
                ...filters,
                assignee_id: next || undefined,
                offset: 0,
              })
            }
            options={assigneeOptions}
            align="end"
          />
        ) : null}

        {hasActiveFilters ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleClear}
            className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </Button>
        ) : null}
      </div>
    </div>
  );
}
