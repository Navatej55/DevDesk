import re
import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

PROJECT_KEY_PATTERN = re.compile(r"^[A-Z][A-Z0-9]{1,15}$")


class ProjectCreate(BaseModel):
    """Payload to create a project inside an organization."""

    name: str = Field(min_length=2, max_length=255)
    key: str = Field(min_length=2, max_length=16)
    description: str | None = Field(default=None, max_length=5000)

    @field_validator("name", mode="before")
    @classmethod
    def strip_name(cls, v: object) -> object:
        if isinstance(v, str):
            return v.strip()
        return v

    @field_validator("key", mode="before")
    @classmethod
    def normalize_key(cls, v: object) -> object:
        if isinstance(v, str):
            return v.strip().upper()
        return v

    @field_validator("key")
    @classmethod
    def validate_key_format(cls, v: str) -> str:
        if not PROJECT_KEY_PATTERN.match(v):
            raise ValueError(
                "Project key must be 2–16 uppercase alphanumeric characters starting with a letter (e.g. DEV, API2)."
            )
        return v

    @field_validator("description", mode="before")
    @classmethod
    def normalize_description(cls, v: object) -> object:
        if isinstance(v, str):
            stripped = v.strip()
            return stripped or None
        return v


class ProjectUpdate(BaseModel):
    """Partial update payload for a project (key is immutable)."""

    name: str | None = Field(default=None, min_length=2, max_length=255)
    description: str | None = Field(default=None, max_length=5000)

    @field_validator("name", mode="before")
    @classmethod
    def strip_name(cls, v: object) -> object:
        if isinstance(v, str):
            return v.strip()
        return v

    @field_validator("description", mode="before")
    @classmethod
    def normalize_description(cls, v: object) -> object:
        if isinstance(v, str):
            stripped = v.strip()
            return stripped or None
        return v


class ProjectResponse(BaseModel):
    """Project representation with database-computed issue statistics."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    key: str
    description: str | None
    issue_count: int
    open_issue_count: int
    created_at: datetime
    updated_at: datetime
