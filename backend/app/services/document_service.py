import logging
import uuid
from collections.abc import Callable
from datetime import datetime, timezone
from pathlib import Path

from fastapi import HTTPException, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.db.session import AsyncSessionLocal
from app.models.document import Document, DocumentStatus
from app.models.organization import Membership, MembershipRole
from app.models.user import User
from app.repositories.document_repository import DocumentRepository
from app.repositories.project_repository import ProjectRepository
from app.schemas.document import (
    DocumentDownloadUrlResponse,
    DocumentListResponse,
    DocumentResponse,
    DocumentSortField,
    SortOrder,
)
from app.schemas.issue import IssueProjectSummary, IssueUserSummary
from app.services.document_extraction_service import (
    DocumentExtractionError,
    DocumentExtractionService,
)
from app.services.storage_service import StorageError, StorageService

logger = logging.getLogger("devdesk.services.documents")

DocumentTaskDispatcher = Callable[[str, int], None]

_UPLOAD_READ_CHUNK_SIZE = 64 * 1024  # 64 KiB bounded stream reads


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_aware(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


async def _read_upload_bounded(file: UploadFile, max_bytes: int) -> bytes:
    """Stream UploadFile in bounded chunks, aborting before large payloads exhaust memory."""
    chunks: list[bytes] = []
    total = 0
    while True:
        block = await file.read(_UPLOAD_READ_CHUNK_SIZE)
        if not block:
            break
        total += len(block)
        if total > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=f"Document exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
            )
        chunks.append(block)
    return b"".join(chunks)


class DocumentService:
    """Business logic for organization-scoped Knowledge Base documents and lifecycle."""

    def __init__(
        self,
        db: AsyncSession,
        *,
        storage_service: StorageService | None = None,
        task_dispatcher: DocumentTaskDispatcher | None = None,
        extraction_service: DocumentExtractionService | None = None,
        cleanup_session_factory: async_sessionmaker[AsyncSession] | None = None,
    ) -> None:
        self.db = db
        self.settings = get_settings()
        self.doc_repo = DocumentRepository(db)
        self.project_repo = ProjectRepository(db)
        self.storage = storage_service or StorageService()
        self.task_dispatcher = task_dispatcher
        self.extractor = extraction_service or DocumentExtractionService(
            max_size_bytes=self.settings.max_document_size_bytes
        )
        self.cleanup_session_factory = cleanup_session_factory or AsyncSessionLocal

    def _dispatch(self, document_id: uuid.UUID, expected_version: int) -> str | None:
        """Dispatch indexing task post-commit, returning any dispatch error message."""
        if self.task_dispatcher is None:
            from app.workers.document_tasks import dispatch_document_processing

            dispatcher: DocumentTaskDispatcher = dispatch_document_processing
        else:
            dispatcher = self.task_dispatcher

        try:
            dispatcher(str(document_id), expected_version)
            return None
        except Exception as exc:
            logger.warning(
                "Background task dispatch failed for document %s v%s: %s",
                document_id,
                expected_version,
                exc,
            )
            return "Background indexing dispatch failed; document remains queued for automatic recovery or manual reindex."

    @staticmethod
    def _ensure_can_manage(
        doc: Document, current_user: User, membership: Membership
    ) -> None:
        is_privileged = membership.role in {
            MembershipRole.OWNER.value,
            MembershipRole.ADMIN.value,
        }
        is_uploader = doc.uploaded_by == current_user.id
        if not is_privileged and not is_uploader:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only workspace owners, admins, or the uploader can modify or delete this document.",
            )

    @staticmethod
    def _to_response(doc: Document) -> DocumentResponse:
        project_summary = (
            IssueProjectSummary(
                id=doc.project.id,
                name=doc.project.name,
                key=doc.project.key,
            )
            if doc.project is not None
            else None
        )
        uploader_summary = (
            IssueUserSummary(
                id=doc.uploader.id,
                full_name=doc.uploader.full_name,
                email=doc.uploader.email,
            )
            if doc.uploader is not None
            else None
        )
        return DocumentResponse(
            id=doc.id,
            organization_id=doc.organization_id,
            project_id=doc.project_id,
            title=doc.title,
            file_key=doc.file_key,
            mime_type=doc.mime_type,
            file_size_bytes=doc.file_size_bytes,
            status=doc.status,
            error_message=doc.error_message,
            processing_version=doc.processing_version,
            chunk_count=doc.chunk_count,
            indexed_at=doc.indexed_at,
            processing_started_at=doc.processing_started_at,
            processing_lease_expires_at=doc.processing_lease_expires_at,
            embedding_provider=doc.embedding_provider,
            embedding_model=doc.embedding_model,
            embedding_dimension=doc.embedding_dimension,
            uploaded_by=doc.uploaded_by,
            project=project_summary,
            uploader=uploader_summary,
            created_at=doc.created_at,
            updated_at=doc.updated_at,
        )

    async def _record_durable_cleanup(
        self,
        *,
        org_id: uuid.UUID,
        file_key: str,
        reason: str,
        error: str,
    ) -> None:
        """Persist a cleanup record in a standalone session when S3 cleanup fails."""
        try:
            async with self.cleanup_session_factory() as session:
                repo = DocumentRepository(session)
                await repo.enqueue_storage_cleanup(
                    organization_id=org_id,
                    file_key=file_key,
                    reason=reason,
                    last_error=error,
                    next_retry_at=_utc_now(),
                )
                await session.commit()
        except Exception as exc:
            logger.error(
                "Failed to persist storage cleanup record for key '%s': %s",
                file_key,
                exc,
            )

    async def upload_document(
        self,
        *,
        org_id: uuid.UUID,
        current_user: User,
        file: UploadFile,
        title: str | None = None,
        project_id: uuid.UUID | None = None,
    ) -> DocumentResponse:
        """Validate upload, store privately in S3, persist DB row, and dispatch post-commit."""
        if project_id is not None:
            project = await self.project_repo.get_by_id(project_id, org_id)
            if project is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Project not found in this organization.",
                )

        if not file.filename or not file.filename.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file must include a filename.",
            )

        raw_bytes = await _read_upload_bounded(
            file, self.settings.max_document_size_bytes
        )

        try:
            clean_name, _ext, canonical_mime = self.extractor.validate_upload_content(
                filename=file.filename,
                content=raw_bytes,
                declared_mime_type=file.content_type,
            )
        except DocumentExtractionError as exc:
            http_status = (
                status.HTTP_413_CONTENT_TOO_LARGE
                if exc.code == "file_too_large"
                else status.HTTP_400_BAD_REQUEST
            )
            raise HTTPException(status_code=http_status, detail=str(exc)) from exc

        resolved_title = clean_name if title is None else title.strip()
        if not resolved_title:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Document title cannot be empty.",
            )
        if len(resolved_title) > 500:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Document title must be 500 characters or fewer.",
            )

        doc_id = uuid.uuid4()
        file_key = StorageService.build_document_key(org_id, doc_id, clean_name)

        try:
            await self.storage.upload_bytes(
                file_key,
                raw_bytes,
                content_type=canonical_mime,
                metadata={
                    "organization_id": str(org_id),
                    "document_id": str(doc_id),
                },
            )
        except StorageError as exc:
            logger.warning("S3 upload failed for org %s: %s", org_id, exc)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Failed to upload document to object storage.",
            ) from exc

        try:
            doc = await self.doc_repo.create(
                document_id=doc_id,
                organization_id=org_id,
                project_id=project_id,
                title=resolved_title,
                file_key=file_key,
                mime_type=canonical_mime,
                file_size_bytes=len(raw_bytes),
                embedding_provider=self.settings.EMBEDDING_PROVIDER,
                embedding_model=self.settings.EMBEDDING_MODEL,
                embedding_dimension=self.settings.EMBEDDING_DIMENSION,
                uploaded_by=current_user.id,
            )
            await self.db.commit()
        except Exception as db_exc:
            await self.db.rollback()
            logger.warning(
                "Database insert failed after S3 upload for key '%s'; attempting cleanup.",
                file_key,
            )
            try:
                await self.storage.delete_object(file_key)
            except StorageError as cleanup_exc:
                await self._record_durable_cleanup(
                    org_id=org_id,
                    file_key=file_key,
                    reason="db_insert_failed",
                    error=str(cleanup_exc),
                )
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to save document metadata.",
            ) from db_exc

        # Dispatch ONLY after DB commit succeeds
        dispatch_error = self._dispatch(doc.id, doc.processing_version)
        if dispatch_error is not None:
            locked = await self.doc_repo.get_by_id(doc.id, org_id, for_update=True)
            if locked is not None and locked.status == DocumentStatus.PENDING.value:
                locked.error_message = dispatch_error
                await self.db.commit()

        loaded = await self.doc_repo.get_with_details(doc.id, org_id)
        assert loaded is not None
        return self._to_response(loaded)

    async def list_documents(
        self,
        *,
        org_id: uuid.UUID,
        project_id: uuid.UUID | None = None,
        status_filter: DocumentStatus | None = None,
        q: str | None = None,
        limit: int = 20,
        offset: int = 0,
        sort_by: DocumentSortField = "created_at",
        sort_order: SortOrder = "desc",
    ) -> DocumentListResponse:
        """List organization documents with filtering, sorting, and bounded pagination."""
        rows, total = await self.doc_repo.list_filtered(
            organization_id=org_id,
            project_id=project_id,
            status_filter=status_filter,
            q=q,
            limit=limit,
            offset=offset,
            sort_by=sort_by,
            sort_order=sort_order,
        )
        return DocumentListResponse(
            items=[self._to_response(row) for row in rows],
            total=total,
            limit=limit,
            offset=offset,
        )

    async def get_document(
        self, org_id: uuid.UUID, document_id: uuid.UUID
    ) -> DocumentResponse:
        """Fetch a single document's metadata within an organization."""
        doc = await self.doc_repo.get_with_details(document_id, org_id)
        if doc is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found.",
            )
        return self._to_response(doc)

    async def get_download_url(
        self, org_id: uuid.UUID, document_id: uuid.UUID
    ) -> DocumentDownloadUrlResponse:
        """Generate a short-lived presigned S3 GET URL for a private document."""
        doc = await self.doc_repo.get_by_id(document_id, org_id)
        if doc is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found.",
            )

        filename = Path(doc.file_key).name or doc.title
        expires = self.settings.S3_PRESIGNED_URL_EXPIRE_SECONDS
        try:
            url = await self.storage.generate_presigned_download_url(
                doc.file_key,
                expires_in=expires,
                filename=filename,
            )
        except StorageError as exc:
            logger.warning("Failed to sign download URL for doc %s: %s", doc.id, exc)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Failed to generate document download URL.",
            ) from exc

        return DocumentDownloadUrlResponse(
            document_id=doc.id,
            url=url,
            expires_in_seconds=expires,
            filename=filename,
        )

    async def reindex_document(
        self,
        *,
        org_id: uuid.UUID,
        document_id: uuid.UUID,
        current_user: User,
        membership: Membership,
    ) -> DocumentResponse:
        """Increment processing_version, reset state under FOR UPDATE, and dispatch post-commit."""
        doc = await self.doc_repo.get_by_id(document_id, org_id, for_update=True)
        if doc is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found.",
            )

        self._ensure_can_manage(doc, current_user, membership)

        now = _utc_now()
        if (
            doc.status == DocumentStatus.PROCESSING.value
            and doc.processing_lease_expires_at is not None
            and _ensure_aware(doc.processing_lease_expires_at) > now
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Document indexing is currently in progress. Please wait until completion or lease expiration.",
            )

        doc.processing_version += 1
        doc.status = DocumentStatus.PENDING.value
        doc.error_message = None
        doc.indexed_at = None
        doc.chunk_count = 0
        doc.processing_started_at = None
        doc.processing_lease_expires_at = None
        doc.processing_claim_token = None
        expected_version = doc.processing_version

        await self.db.commit()

        dispatch_error = self._dispatch(doc.id, expected_version)
        if dispatch_error is not None:
            locked = await self.doc_repo.get_by_id(doc.id, org_id, for_update=True)
            if (
                locked is not None
                and locked.processing_version == expected_version
                and locked.status == DocumentStatus.PENDING.value
            ):
                locked.error_message = dispatch_error
                await self.db.commit()

        loaded = await self.doc_repo.get_with_details(doc.id, org_id)
        assert loaded is not None
        return self._to_response(loaded)

    async def delete_document(
        self,
        *,
        org_id: uuid.UUID,
        document_id: uuid.UUID,
        current_user: User,
        membership: Membership,
    ) -> None:
        """Supersede running workers, delete DB chunks/document atomically, then delete S3 object."""
        doc = await self.doc_repo.get_by_id(document_id, org_id, for_update=True)
        if doc is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found.",
            )

        self._ensure_can_manage(doc, current_user, membership)

        file_key = doc.file_key
        doc_org_id = doc.organization_id

        # Increment version prior to removal to supersede any concurrent worker state
        doc.processing_version += 1
        await self.db.flush()

        await self.doc_repo.delete(doc)
        await self.db.commit()

        try:
            await self.storage.delete_object(file_key)
        except StorageError as exc:
            logger.warning(
                "Deleted DB document %s, but S3 delete failed for key '%s'; recording for reconciliation.",
                document_id,
                file_key,
            )
            await self.doc_repo.enqueue_storage_cleanup(
                organization_id=doc_org_id,
                file_key=file_key,
                reason="post_delete_s3_failed",
                last_error=str(exc),
                next_retry_at=_utc_now(),
            )
            await self.db.commit()
