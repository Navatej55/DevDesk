import type {
  IssuePriority,
  IssueSortField,
  IssueStatus,
  IssueType,
  SortOrder,
} from "@/types/api";

export interface PersistedIssueFilters {
  project_id?: string;
  status?: IssueStatus;
  priority?: IssuePriority;
  type?: IssueType;
  assignee_id?: string;
  q?: string;
  sort_by?: IssueSortField;
  sort_order?: SortOrder;
}

const STORAGE_KEY_PREFIX = "devdesk:issues-filters:";

function getStorageKey(orgId: string): string {
  return `${STORAGE_KEY_PREFIX}${orgId}`;
}

export function loadSavedIssueFilters(
  orgId: string | undefined,
): PersistedIssueFilters | null {
  if (!orgId || typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(getStorageKey(orgId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as PersistedIssueFilters;
  } catch {
    return null;
  }
}

export function saveIssueFilters(
  orgId: string | undefined,
  filters: PersistedIssueFilters,
): void {
  if (!orgId || typeof window === "undefined") {
    return;
  }
  try {
    const cleaned: PersistedIssueFilters = {};
    if (filters.project_id) cleaned.project_id = filters.project_id;
    if (filters.status) cleaned.status = filters.status;
    if (filters.priority) cleaned.priority = filters.priority;
    if (filters.type) cleaned.type = filters.type;
    if (filters.assignee_id && filters.assignee_id !== "me") {
      cleaned.assignee_id = filters.assignee_id;
    }
    if (filters.q?.trim()) cleaned.q = filters.q.trim();
    if (filters.sort_by && filters.sort_by !== "created_at") {
      cleaned.sort_by = filters.sort_by;
    }
    if (filters.sort_order && filters.sort_order !== "desc") {
      cleaned.sort_order = filters.sort_order;
    }

    if (Object.keys(cleaned).length === 0) {
      window.sessionStorage.removeItem(getStorageKey(orgId));
    } else {
      window.sessionStorage.setItem(
        getStorageKey(orgId),
        JSON.stringify(cleaned),
      );
    }
  } catch {
    // sessionStorage unavailable (e.g. restricted privacy mode)
  }
}

export function buildFilterQueryString(
  filters: PersistedIssueFilters,
  options: { includeAssignee: boolean },
): string {
  const params = new URLSearchParams();
  if (filters.project_id) params.set("project_id", filters.project_id);
  if (filters.status) params.set("status", filters.status);
  if (filters.priority) params.set("priority", filters.priority);
  if (filters.type) params.set("type", filters.type);
  if (
    options.includeAssignee &&
    filters.assignee_id &&
    filters.assignee_id !== "me"
  ) {
    params.set("assignee_id", filters.assignee_id);
  }
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  if (filters.sort_by && filters.sort_by !== "created_at") {
    params.set("sort_by", filters.sort_by);
  }
  if (filters.sort_order && filters.sort_order !== "desc") {
    params.set("sort_order", filters.sort_order);
  }
  return params.toString();
}
