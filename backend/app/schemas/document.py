import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.schemas.issue import IssueProjectSummary, IssueUserSummary

DocumentSortField = Literal[
    "created_at",
    "updated_at",
    "title",
    "status",
    "chunk_count",
]
SortOrder = Literal["asc", "desc"]


class DocumentResponse(BaseModel):
    """Metadata and indexing lifecycle representation of an uploaded document."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    project_id: uuid.UUID | None
    title: str
    file_key: str
    mime_type: str
    file_size_bytes: int | None
    status: str
    error_message: str | None
    processing_version: int
    chunk_count: int
    indexed_at: datetime | None
    processing_started_at: datetime | None
    processing_lease_expires_at: datetime | None
    embedding_provider: str
    embedding_model: str
    embedding_dimension: int
    uploaded_by: uuid.UUID | None
    project: IssueProjectSummary | None = None
    uploader: IssueUserSummary | None = None
    created_at: datetime
    updated_at: datetime


class DocumentListResponse(BaseModel):
    """Paginated listing of organization-scoped documents."""

    items: list[DocumentResponse]
    total: int
    limit: int
    offset: int


class DocumentDownloadUrlResponse(BaseModel):
    """Short-lived presigned S3 download URL payload."""

    document_id: uuid.UUID
    url: str
    expires_in_seconds: int
    filename: str
