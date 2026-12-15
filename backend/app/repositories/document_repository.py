import uuid
from collections.abc import Sequence
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import Select, delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.models.document import (
    Document,
    DocumentChunk,
    DocumentStatus,
    StorageCleanupRecord,
)
from app.schemas.document import DocumentSortField, SortOrder


class DocumentRepository:
    """Data access methods for Document, DocumentChunk, and StorageCleanupRecord entities."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    @staticmethod
    def _apply_detail_options(stmt: Select[Any]) -> Select[Any]:
        return stmt.options(
            joinedload(Document.project),
            joinedload(Document.uploader),
        )

    async def get_by_id(
        self,
        document_id: uuid.UUID,
        organization_id: uuid.UUID,
        *,
        for_update: bool = False,
    ) -> Document | None:
        """Fetch an organization-scoped document, optionally locking its row."""
        stmt = select(Document).where(
            Document.id == document_id,
            Document.organization_id == organization_id,
        )
        if for_update:
            stmt = stmt.with_for_update()
        result = await self.db.execute(stmt)
        return result.scalar_one_or_none()

    async def get_with_details(
        self, document_id: uuid.UUID, organization_id: uuid.UUID
    ) -> Document | None:
        """Fetch an organization-scoped document with project and uploader relationships."""
        stmt = self._apply_detail_options(
            select(Document).where(
                Document.id == document_id,
                Document.organization_id == organization_id,
            )
        )
        result = await self.db.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_id_unscoped_for_update(
        self, document_id: uuid.UUID
    ) -> Document | None:
        """Fetch and row-lock a document by ID for background worker execution."""
        result = await self.db.execute(
            select(Document).where(Document.id == document_id).with_for_update()
        )
        return result.scalar_one_or_none()

    async def create(
        self,
        *,
        document_id: uuid.UUID | None = None,
        organization_id: uuid.UUID,
        project_id: uuid.UUID | None,
        title: str,
        file_key: str,
        mime_type: str,
        file_size_bytes: int,
        embedding_provider: str,
        embedding_model: str,
        embedding_dimension: int,
        uploaded_by: uuid.UUID | None,
    ) -> Document:
        """Create a new pending document metadata record."""
        doc = Document(
            id=document_id or uuid.uuid4(),
            organization_id=organization_id,
            project_id=project_id,
            title=title.strip(),
            file_key=file_key,
            mime_type=mime_type,
            file_size_bytes=file_size_bytes,
            status=DocumentStatus.PENDING.value,
            processing_version=1,
            chunk_count=0,
            embedding_provider=embedding_provider,
            embedding_model=embedding_model,
            embedding_dimension=embedding_dimension,
            uploaded_by=uploaded_by,
        )
        self.db.add(doc)
        await self.db.flush()
        return doc

    async def list_filtered(
        self,
        *,
        organization_id: uuid.UUID,
        project_id: uuid.UUID | None = None,
        status_filter: DocumentStatus | None = None,
        q: str | None = None,
        limit: int = 20,
        offset: int = 0,
        sort_by: DocumentSortField = "created_at",
        sort_order: SortOrder = "desc",
    ) -> tuple[list[Document], int]:
        """List organization documents with server-side filtering, sorting, and pagination."""
        conditions = [Document.organization_id == organization_id]
        if project_id is not None:
            conditions.append(Document.project_id == project_id)
        if status_filter is not None:
            conditions.append(Document.status == status_filter.value)
        if q is not None and q.strip():
            term = f"%{q.strip()}%"
            conditions.append(Document.title.ilike(term))

        total_result = await self.db.execute(
            select(func.count(Document.id)).where(*conditions)
        )
        total = int(total_result.scalar_one() or 0)

        sort_column_map = {
            "created_at": Document.created_at,
            "updated_at": Document.updated_at,
            "title": func.lower(Document.title),
            "status": Document.status,
            "chunk_count": Document.chunk_count,
        }
        primary_col = sort_column_map[sort_by]
        primary_order = (
            primary_col.asc() if sort_order == "asc" else primary_col.desc()
        )

        stmt = (
            self._apply_detail_options(select(Document).where(*conditions))
            .order_by(primary_order, Document.created_at.desc(), Document.id.desc())
            .limit(limit)
            .offset(offset)
        )
        rows = (await self.db.execute(stmt)).scalars().all()
        return list(rows), total

    async def delete_chunks_for_document(self, document_id: uuid.UUID) -> None:
        """Delete all persisted chunks for a document."""
        await self.db.execute(
            delete(DocumentChunk).where(DocumentChunk.document_id == document_id)
        )
        await self.db.flush()

    async def bulk_insert_chunks(self, chunks: Sequence[DocumentChunk]) -> None:
        """Insert newly computed DocumentChunk rows inside the caller's transaction."""
        if not chunks:
            return
        self.db.add_all(list(chunks))
        await self.db.flush()

    async def delete(self, doc: Document) -> None:
        """Delete a document (and cascade-delete chunks)."""
        await self.delete_chunks_for_document(doc.id)
        await self.db.execute(delete(Document).where(Document.id == doc.id))
        await self.db.flush()

    async def list_recoverable_documents(
        self,
        *,
        pending_cutoff: datetime,
        now: datetime,
        limit: int = 50,
    ) -> list[Document]:
        """Find pending docs missed on dispatch and processing docs whose lease expired."""
        stmt = (
            select(Document)
            .where(
                or_(
                    (Document.status == DocumentStatus.PENDING.value)
                    & (Document.updated_at <= pending_cutoff),
                    (Document.status == DocumentStatus.PROCESSING.value)
                    & (Document.processing_lease_expires_at.is_not(None))
                    & (Document.processing_lease_expires_at <= now),
                )
            )
            .order_by(Document.updated_at.asc())
            .limit(limit)
        )
        result = await self.db.execute(stmt)
        return list(result.scalars().all())

    async def enqueue_storage_cleanup(
        self,
        *,
        file_key: str,
        reason: str,
        organization_id: uuid.UUID | None = None,
        last_error: str | None = None,
        next_retry_at: datetime,
    ) -> None:
        """Upsert a durable S3 orphan cleanup record so repeated failures never lose track."""
        stmt = (
            pg_insert(StorageCleanupRecord)
            .values(
                id=uuid.uuid4(),
                organization_id=organization_id,
                file_key=file_key,
                reason=reason,
                attempts=0,
                last_error=last_error[:1000] if last_error else None,
                next_retry_at=next_retry_at,
                resolved_at=None,
            )
            .on_conflict_do_update(
                index_elements=[StorageCleanupRecord.file_key],
                set_={
                    "reason": reason,
                    "last_error": last_error[:1000] if last_error else None,
                    "next_retry_at": next_retry_at,
                    "resolved_at": None,
                },
            )
        )
        await self.db.execute(stmt)
        await self.db.flush()

    async def list_pending_storage_cleanups(
        self, *, now: datetime, limit: int = 50
    ) -> list[StorageCleanupRecord]:
        """List unresolved S3 cleanup records whose next retry time has arrived."""
        result = await self.db.execute(
            select(StorageCleanupRecord)
            .where(
                StorageCleanupRecord.resolved_at.is_(None),
                StorageCleanupRecord.next_retry_at <= now,
            )
            .order_by(StorageCleanupRecord.next_retry_at.asc())
            .limit(limit)
        )
        return list(result.scalars().all())

    async def mark_cleanup_resolved(
        self, record: StorageCleanupRecord, resolved_at: datetime
    ) -> None:
        record.resolved_at = resolved_at
        record.last_error = None
        await self.db.flush()

    async def mark_cleanup_retry(
        self,
        record: StorageCleanupRecord,
        *,
        error: str,
        now: datetime,
    ) -> None:
        record.attempts += 1
        record.last_error = error[:1000]
        backoff_seconds = min(3600, 30 * (2 ** min(record.attempts, 7)))
        record.next_retry_at = now + timedelta(seconds=backoff_seconds)
        await self.db.flush()
