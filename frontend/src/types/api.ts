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
