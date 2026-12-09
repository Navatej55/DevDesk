import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class OrganizationCreate(BaseModel):
    """Payload to create a new organization workspace."""

    name: str = Field(min_length=2, max_length=120)


class OrganizationUpdate(BaseModel):
    """Payload to update an existing organization workspace."""

    name: str = Field(min_length=2, max_length=120)


class OrganizationResponse(BaseModel):
    """Organization details including the current user's role."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    slug: str
    role: str
    created_at: datetime


class MemberAddRequest(BaseModel):
    """Payload to add an existing user to an organization."""

    email: EmailStr
    role: Literal["admin", "member"] = "member"


class MemberRoleUpdate(BaseModel):
    """Payload to update a member's role inside an organization."""

    role: Literal["owner", "admin", "member"]


class MemberResponse(BaseModel):
    """Organization member profile and role."""

    model_config = ConfigDict(from_attributes=True)

    user_id: uuid.UUID
    email: EmailStr
    full_name: str
    role: str
    joined_at: datetime
