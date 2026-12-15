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
  redis?: string;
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

export type DocumentStatus = "pending" | "processing" | "indexed" | "failed";

export type DocumentSortField =
  | "created_at"
  | "updated_at"
  | "title"
  | "status"
  | "chunk_count";

export interface DocumentItem {
  id: string;
  organization_id: string;
  project_id: string | null;
  title: string;
  file_key: string;
  mime_type: string;
  file_size_bytes: number | null;
  status: DocumentStatus;
  error_message: string | null;
  processing_version: number;
  chunk_count: number;
  indexed_at: string | null;
  processing_started_at: string | null;
  processing_lease_expires_at: string | null;
  embedding_provider: string;
  embedding_model: string;
  embedding_dimension: number;
  uploaded_by: string | null;
  project: IssueProjectSummary | null;
  uploader: IssueUserSummary | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentListResponse {
  items: DocumentItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface DocumentFilterParams {
  project_id?: string;
  status?: DocumentStatus;
  q?: string;
  limit?: number;
  offset?: number;
  sort_by?: DocumentSortField;
  sort_order?: SortOrder;
}

export interface DocumentDownloadUrlResponse {
  document_id: string;
  url: string;
  expires_in_seconds: number;
  filename: string;
}

export type RetrievalSourceType = "vector" | "fts";

export interface AskQuestionRequest {
  question: string;
  project_id?: string | null;
  top_k?: number;
}

export interface CitationItem {
  document_id: string;
  document_title: string;
  chunk_id: string;
  chunk_index: number;
  page_number: number | null;
  page_end: number | null;
  excerpt: string;
  score: number;
  vector_similarity: number | null;
  fts_score: number | null;
  retrieval_sources: RetrievalSourceType[];
}

export interface AskQuestionResponse {
  answer: string;
  grounded: boolean;
  insufficient_evidence: boolean;
  citations: CitationItem[];
  model: string;
  provider: string;
  retrieved_chunk_count: number;
}
