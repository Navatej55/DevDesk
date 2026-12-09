import uuid
from pydantic import BaseModel, ConfigDict, EmailStr, Field


class RegisterRequest(BaseModel):
    """Payload for registering a new user and creating their initial workspace."""

    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    organization_name: str = Field(min_length=2, max_length=120)


class LoginRequest(BaseModel):
    """Payload for authenticating with email and password."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserUpdateRequest(BaseModel):
    """Payload for updating the authenticated user's profile."""

    full_name: str = Field(min_length=2, max_length=120)


class OrganizationSummary(BaseModel):
    """Compact organization membership summary returned with user profile."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    slug: str
    role: str


class UserResponse(BaseModel):
    """Authenticated user representation."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    full_name: str
    is_active: bool
    organizations: list[OrganizationSummary] = []


class TokenResponse(BaseModel):
    """Access token and user context returned upon login or registration."""

    access_token: str
    token_type: str = "bearer"
    user: UserResponse
