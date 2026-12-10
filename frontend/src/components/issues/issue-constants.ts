import type { IssuePriority, IssueStatus, IssueType } from "@/types/api";

export const ISSUE_STATUS_OPTIONS: ReadonlyArray<{
  value: IssueStatus;
  label: string;
}> = [
  { value: "todo", label: "Todo" },
  { value: "in_progress", label: "In Progress" },
  { value: "in_review", label: "In Review" },
  { value: "done", label: "Done" },
];

export const ISSUE_PRIORITY_OPTIONS: ReadonlyArray<{
  value: IssuePriority;
  label: string;
}> = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
];

export const ISSUE_TYPE_OPTIONS: ReadonlyArray<{
  value: IssueType;
  label: string;
}> = [
  { value: "task", label: "Task" },
  { value: "bug", label: "Bug" },
];
