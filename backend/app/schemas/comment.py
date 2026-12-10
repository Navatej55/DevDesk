import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.issue import IssueUserSummary


class _ValidatedCommentBody(BaseModel):
    """Shared validation for comment body payloads."""

    body: str = Field(min_length=1, max_length=10000)

    @field_validator("body", mode="before")
    @classmethod
    def strip_body(cls, v: object) -> object:
        if isinstance(v, str):
            return v.strip()
        return v


class CommentCreate(_ValidatedCommentBody):
    """Payload to create a comment on an issue (author comes from JWT)."""

    pass


class CommentUpdate(_ValidatedCommentBody):
    """Payload to edit an existing comment."""

    pass


class CommentResponse(BaseModel):
    """Comment representation with embedded author summary."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    issue_id: uuid.UUID
    organization_id: uuid.UUID
    author: IssueUserSummary | None
    body: str
    created_at: datetime
    updated_at: datetime


class CommentListResponse(BaseModel):
    """Paginated comment listing response."""

    items: list[CommentResponse]
    total: int
    limit: int
    offset: int
