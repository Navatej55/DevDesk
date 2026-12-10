import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.issue import IssuePriority, IssueStatus, IssueType


class IssueUserSummary(BaseModel):
    """Compact user representation embedded in issue responses."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: EmailStr


class IssueProjectSummary(BaseModel):
    """Compact project representation embedded in issue responses."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    key: str


class IssueCreate(BaseModel):
    """Payload to create an issue inside a project (reporter comes from JWT)."""

    title: str = Field(min_length=2, max_length=500)
    description: str | None = Field(default=None, max_length=20000)
    type: IssueType = IssueType.TASK
    status: IssueStatus = IssueStatus.TODO
    priority: IssuePriority = IssuePriority.MEDIUM
    assignee_id: uuid.UUID | None = None

    @field_validator("title", mode="before")
    @classmethod
    def strip_title(cls, v: object) -> object:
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


class IssueUpdate(BaseModel):
    """Partial update payload for an issue."""

    title: str | None = Field(default=None, min_length=2, max_length=500)
    description: str | None = Field(default=None, max_length=20000)
    type: IssueType | None = None
    status: IssueStatus | None = None
    priority: IssuePriority | None = None
    assignee_id: uuid.UUID | None = None

    @field_validator("title", mode="before")
    @classmethod
    def strip_title(cls, v: object) -> object:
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


class IssueResponse(BaseModel):
    """Full issue representation with computed issue_key and relational summaries."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    project_id: uuid.UUID
    issue_number: int
    issue_key: str
    title: str
    description: str | None
    type: str
    status: str
    priority: str
    project: IssueProjectSummary
    reporter: IssueUserSummary | None
    assignee: IssueUserSummary | None
    comment_count: int
    created_at: datetime
    updated_at: datetime


class IssueListResponse(BaseModel):
    """Paginated issue listing response."""

    items: list[IssueResponse]
    total: int
    limit: int
    offset: int


class IssueStatsResponse(BaseModel):
    """Database-computed workspace issue metrics."""

    total_issues: int
    open_issues: int
    assigned_to_me_open: int


IssueSortField = Literal[
    "created_at", "updated_at", "issue_number", "priority", "status", "title"
]
SortOrder = Literal["asc", "desc"]
