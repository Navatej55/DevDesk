import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_org_membership, get_current_user
from app.db.session import get_db
from app.models.document import DocumentStatus
from app.models.organization import Membership
from app.models.user import User
from app.schemas.document import (
    DocumentDownloadUrlResponse,
    DocumentListResponse,
    DocumentResponse,
    DocumentSortField,
    SortOrder,
)
from app.services.document_service import DocumentService, DocumentTaskDispatcher
from app.services.storage_service import StorageService
from app.workers.document_tasks import dispatch_document_processing

router = APIRouter(prefix="/orgs/{org_id}/documents", tags=["Documents"])


def get_storage_service() -> StorageService:
    """Dependency providing the configured StorageService instance."""
    return StorageService()


def get_document_task_dispatcher() -> DocumentTaskDispatcher:
    """Dependency providing the post-commit Celery document task dispatcher."""
    return dispatch_document_processing


@router.post(
    "",
    response_model=DocumentResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_document(
    org_id: uuid.UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    _: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
    storage_service: Annotated[StorageService, Depends(get_storage_service)],
    task_dispatcher: Annotated[
        DocumentTaskDispatcher, Depends(get_document_task_dispatcher)
    ],
    file: UploadFile = File(...),
    title: str | None = Form(default=None),
    project_id: uuid.UUID | None = Form(default=None),
) -> DocumentResponse:
    """Upload a PDF, TXT, or Markdown file to S3 and queue background indexing."""
    return await DocumentService(
        db,
        storage_service=storage_service,
        task_dispatcher=task_dispatcher,
    ).upload_document(
        org_id=org_id,
        current_user=current_user,
        file=file,
        title=title,
        project_id=project_id,
    )


@router.get("", response_model=DocumentListResponse)
async def list_documents(
    org_id: uuid.UUID,
    _: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
    project_id: uuid.UUID | None = None,
    status_filter: Annotated[DocumentStatus | None, Query(alias="status")] = None,
    q: Annotated[str | None, Query(max_length=200)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
    sort_by: DocumentSortField = "created_at",
    sort_order: SortOrder = "desc",
) -> DocumentListResponse:
    """List organization documents with project/status filtering, search, and pagination."""
    return await DocumentService(db).list_documents(
        org_id=org_id,
        project_id=project_id,
        status_filter=status_filter,
        q=q,
        limit=limit,
        offset=offset,
        sort_by=sort_by,
        sort_order=sort_order,
    )


@router.get("/{document_id}", response_model=DocumentResponse)
async def get_document(
    org_id: uuid.UUID,
    document_id: uuid.UUID,
    _: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DocumentResponse:
    """Fetch metadata and indexing status for an organization-scoped document."""
    return await DocumentService(db).get_document(org_id, document_id)


@router.get("/{document_id}/download-url", response_model=DocumentDownloadUrlResponse)
async def get_document_download_url(
    org_id: uuid.UUID,
    document_id: uuid.UUID,
    _: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
    storage_service: Annotated[StorageService, Depends(get_storage_service)],
) -> DocumentDownloadUrlResponse:
    """Generate a temporary presigned AWS S3 download URL for a private document."""
    return await DocumentService(
        db, storage_service=storage_service
    ).get_download_url(org_id, document_id)


@router.post("/{document_id}/reindex", response_model=DocumentResponse)
async def reindex_document(
    org_id: uuid.UUID,
    document_id: uuid.UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    membership: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
    task_dispatcher: Annotated[
        DocumentTaskDispatcher, Depends(get_document_task_dispatcher)
    ],
) -> DocumentResponse:
    """Increment processing_version and requeue background indexing (owner/admin/uploader)."""
    return await DocumentService(
        db, task_dispatcher=task_dispatcher
    ).reindex_document(
        org_id=org_id,
        document_id=document_id,
        current_user=current_user,
        membership=membership,
    )


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    org_id: uuid.UUID,
    document_id: uuid.UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    membership: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
    storage_service: Annotated[StorageService, Depends(get_storage_service)],
) -> Response:
    """Delete an organization document, its chunks, and its S3 object (owner/admin/uploader)."""
    await DocumentService(db, storage_service=storage_service).delete_document(
        org_id=org_id,
        document_id=document_id,
        current_user=current_user,
        membership=membership,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
