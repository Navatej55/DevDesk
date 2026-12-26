"use client";

import { useId, useMemo } from "react";
import { ArrowUpDown, RefreshCw, Search, X } from "lucide-react";

import { AppSelect, type AppSelectOption } from "@/components/ui/app-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type {
  DocumentFilterParams,
  DocumentSortField,
  DocumentStatus,
} from "@/features/knowledge/types/document";
import type { Project } from "@/types/api";

interface DocumentFiltersBarProps {
  filters: DocumentFilterParams;
  onChange: (next: DocumentFilterParams) => void;
  projects: Project[];
  hasInFlight?: boolean;
  isFetching?: boolean;
}

const STATUS_OPTIONS: ReadonlyArray<AppSelectOption> = [
  { value: "", label: "All statuses" },
  { value: "indexed", label: "Indexed", dotColor: "var(--status-done)" },
  {
    value: "processing",
    label: "Processing",
    dotColor: "var(--status-review)",
  },
  { value: "pending", label: "Pending", dotColor: "var(--status-progress)" },
  { value: "failed", label: "Failed", dotColor: "var(--priority-urgent)" },
];

const SORT_OPTIONS: ReadonlyArray<AppSelectOption<DocumentSortField>> = [
  { value: "created_at", label: "Upload date" },
  { value: "updated_at", label: "Last updated" },
  { value: "title", label: "Title" },
  { value: "status", label: "Status" },
  { value: "chunk_count", label: "Chunk count" },
];

export function DocumentFiltersBar({
  filters,
  onChange,
  projects,
  hasInFlight = false,
  isFetching = false,
}: DocumentFiltersBarProps) {
  const uid = useId();
  const hasActiveFilters = Boolean(
    filters.q || filters.project_id || filters.status,
  );

  const projectOptions = useMemo<AppSelectOption[]>(
    () => [
      { value: "", label: "All projects" },
      ...projects.map((p) => ({
        value: p.id,
        label: `${p.key} — ${p.name}`,
      })),
    ],
    [projects],
  );

  const handleClear = () => {
    onChange({
      ...filters,
      q: undefined,
      project_id: undefined,
      status: undefined,
      offset: 0,
    });
  };

  return (
    <div className="space-y-2.5">
      <div
        role="search"
        aria-label="Filter knowledge base documents"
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
            aria-label="Search documents by title"
            placeholder="Search documents by title..."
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

          <AppSelect
            id={`${uid}-status`}
            ariaLabel="Filter by processing status"
            value={filters.status ?? ""}
            onValueChange={(next) =>
              onChange({
                ...filters,
                status: (next || undefined) as DocumentStatus | undefined,
                offset: 0,
              })
            }
            options={STATUS_OPTIONS}
          />

          <AppSelect<DocumentSortField>
            id={`${uid}-sort`}
            ariaLabel="Sort documents by"
            prefix="Sort:"
            value={filters.sort_by ?? "created_at"}
            onValueChange={(next) =>
              onChange({
                ...filters,
                sort_by: next,
                offset: 0,
              })
            }
            options={SORT_OPTIONS}
            align="end"
          />

          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Sort order ${filters.sort_order === "asc" ? "ascending" : "descending"}`}
            onClick={() =>
              onChange({
                ...filters,
                sort_order: filters.sort_order === "asc" ? "desc" : "asc",
                offset: 0,
              })
            }
            className="h-8 px-2.5 text-xs"
          >
            <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
            {filters.sort_order === "asc" ? "Asc" : "Desc"}
          </Button>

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

      {hasInFlight ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border border-status-review-border bg-status-review-soft px-3 py-1.5 text-xs text-status-review"
        >
          <RefreshCw
            className={`h-3 w-3 shrink-0 ${isFetching ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>
            Live status sync active — checking pending/processing documents every
            4s.
          </span>
        </div>
      ) : null}
    </div>
  );
}
