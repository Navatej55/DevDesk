export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  role: "owner" | "admin" | "member" | string;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  organizations: OrganizationSummary[];
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface Organization extends OrganizationSummary {
  created_at: string;
}

export interface OrganizationMember {
  user_id: string;
  email: string;
  full_name: string;
  role: "owner" | "admin" | "member" | string;
  joined_at: string;
}

export interface WorkspaceInvitation {
  id: string;
  organization_id: string;
  email: string;
  role: "admin" | "member" | string;
  status: "pending" | "accepted" | "revoked" | string;
  token: string;
  invite_url: string;
  expires_at: string;
  created_at: string;
}

export interface InvitationPreview {
  organization_name: string;
  organization_slug: string;
  email: string;
  role: string;
  status: string;
  is_expired: boolean;
  expires_at: string;
  user_exists: boolean;
}

export interface PendingUserInvitation {
  id: string;
  organization_id: string;
  organization_name: string;
  organization_slug: string;
  role: string;
  token: string;
  expires_at: string;
  created_at: string;
}

export interface HealthData {
  status: string;
  app_name: string;
  environment: string;
  database: string;
}

export type IssueType = "task" | "bug";
export type IssueStatus = "todo" | "in_progress" | "in_review" | "done";
export type IssuePriority = "low" | "medium" | "high" | "urgent";
export type IssueSortField =
  | "created_at"
  | "updated_at"
  | "issue_number"
  | "priority"
  | "status"
  | "title";
export type SortOrder = "asc" | "desc";

export interface Project {
  id: string;
  organization_id: string;
  name: string;
  key: string;
  description: string | null;
  issue_count: number;
  open_issue_count: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectCreatePayload {
  name: string;
  key: string;
  description?: string | null;
}

export interface ProjectUpdatePayload {
  name?: string;
  description?: string | null;
}

export interface IssueUserSummary {
  id: string;
  full_name: string;
  email: string;
}

export interface IssueProjectSummary {
  id: string;
  name: string;
  key: string;
}

export interface Issue {
  id: string;
  organization_id: string;
  project_id: string;
  issue_number: number;
  issue_key: string;
  title: string;
  description: string | null;
  type: IssueType;
  status: IssueStatus;
  priority: IssuePriority;
  project: IssueProjectSummary;
  reporter: IssueUserSummary | null;
  assignee: IssueUserSummary | null;
  comment_count: number;
  created_at: string;
  updated_at: string;
}

export interface IssueListResponse {
  items: Issue[];
  total: number;
  limit: number;
  offset: number;
}

export interface IssueStatsResponse {
  total_issues: number;
  open_issues: number;
  assigned_to_me_open: number;
}

export interface IssueCreatePayload {
  title: string;
  description?: string | null;
  type?: IssueType;
  status?: IssueStatus;
  priority?: IssuePriority;
  assignee_id?: string | null;
}

export interface IssueUpdatePayload {
  title?: string;
  description?: string | null;
  type?: IssueType;
  status?: IssueStatus;
  priority?: IssuePriority;
  assignee_id?: string | null;
}

export interface IssueFilterParams {
  project_id?: string;
  status?: IssueStatus;
  priority?: IssuePriority;
  type?: IssueType;
  assignee_id?: string;
  q?: string;
  limit?: number;
  offset?: number;
  sort_by?: IssueSortField;
  sort_order?: SortOrder;
}

export interface Comment {
  id: string;
  issue_id: string;
  organization_id: string;
  author: IssueUserSummary | null;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface CommentListResponse {
  items: Comment[];
  total: number;
  limit: number;
  offset: number;
}

export interface CommentPayload {
  body: string;
}
