import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class InvitationCreate(BaseModel):
    """Payload to create a tokenized workspace invitation."""

    email: EmailStr
    role: Literal["admin", "member"] = "member"


class InvitationResponse(BaseModel):
    """Workspace invitation details returned to workspace admins/owners."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    email: EmailStr
    role: str
    status: str
    token: str
    invite_url: str
    expires_at: datetime
    created_at: datetime


class InvitationPreviewResponse(BaseModel):
    """Public metadata for an invitation link before acceptance."""

    organization_name: str
    organization_slug: str
    email: EmailStr
    role: str
    status: str
    is_expired: bool
    expires_at: datetime
    user_exists: bool


class InvitationAcceptRegisterRequest(BaseModel):
    """Payload for a new user accepting an invitation without creating a workspace."""

    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=128)


class PendingUserInvitationResponse(BaseModel):
    """In-app pending workspace invitation for the authenticated user."""

    id: uuid.UUID
    organization_id: uuid.UUID
    organization_name: str
    organization_slug: str
    role: str
    token: str
    expires_at: datetime
    created_at: datetime
