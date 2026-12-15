"use client";

import { ArrowUpDown, RefreshCw, Search, X } from "lucide-react";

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

const STATUS_OPTIONS: { value: DocumentStatus; label: string }[] = [
  { value: "indexed", label: "Indexed" },
  { value: "processing", label: "Processing" },
  { value: "pending", label: "Pending" },
  { value: "failed", label: "Failed" },
];

const SORT_OPTIONS: { value: DocumentSortField; label: string }[] = [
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
  const hasActiveFilters = Boolean(
    filters.q || filters.project_id || filters.status,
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
        className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="relative flex-1 lg:max-w-xs">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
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
            className="h-8 pl-8 text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
            className="h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.key} — {p.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by processing status"
            value={filters.status ?? ""}
            onChange={(e) =>
              onChange({
                ...filters,
                status: (e.target.value || undefined) as
                  | DocumentStatus
                  | undefined,
                offset: 0,
              })
            }
            className="h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort documents by"
            value={filters.sort_by ?? "created_at"}
            onChange={(e) =>
              onChange({
                ...filters,
                sort_by: e.target.value as DocumentSortField,
                offset: 0,
              })
            }
            className="h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                Sort: {opt.label}
              </option>
            ))}
          </select>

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
            <ArrowUpDown className="mr-1 h-3.5 w-3.5" />
            {filters.sort_order === "asc" ? "Asc" : "Desc"}
          </Button>

          {hasActiveFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClear}
              className="h-8 px-2 text-xs text-muted-foreground"
            >
              <X className="mr-1 h-3.5 w-3.5" />
              Clear
            </Button>
          ) : null}
        </div>
      </div>

      {hasInFlight ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <RefreshCw
            className={`h-3 w-3 ${isFetching ? "animate-spin text-foreground" : ""}`}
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
