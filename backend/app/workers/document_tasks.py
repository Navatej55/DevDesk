import asyncio
import logging
import uuid
from collections.abc import Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from sqlalchemy.exc import IntegrityError, OperationalError, SQLAlchemyError
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.models.document import (
    Document,
    DocumentChunk,
    DocumentStatus,
    StorageCleanupRecord,
)
from app.repositories.document_repository import DocumentRepository
from app.services.ai import (
    AIConfigurationError,
    AIProviderError,
    AIRateLimitError,
    AITimeoutError,
    EmbeddingProvider,
    InvalidEmbeddingResponseError,
    get_embedding_provider,
)
from app.services.chunking_service import ChunkingService, TextChunk
from app.services.document_extraction_service import (
    DocumentExtractionError,
    DocumentExtractionService,
)
from app.services.storage_service import StorageError, StorageService
from app.workers.celery_app import celery_app

logger = logging.getLogger("devdesk.workers.documents")

_PERMANENT_STORAGE_CODES = {"NoSuchKey", "404", "403", "AccessDenied"}


class PermanentProcessingError(RuntimeError):
    """Non-retryable document ingestion failure (bad file, unsupported format, etc.)."""


class TransientProcessingError(RuntimeError):
    """Retryable upstream/storage/network failure during document ingestion."""


@dataclass(frozen=True)
class WorkerOutcome:
    """Structured outcome returned by background document ingestion."""

    status: str
    document_id: str
    expected_version: int
    chunk_count: int = 0
    detail: str | None = None


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_aware(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


@asynccontextmanager
async def _create_worker_session_factory() -> Any:
    """Create a per-task NullPool async engine & session factory safe for asyncio.run()."""
    settings = get_settings()
    engine = create_async_engine(
        settings.DATABASE_URL,
        echo=False,
        pool_pre_ping=True,
        poolclass=NullPool,
    )
    session_factory = async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
    try:
        yield session_factory
    finally:
        await engine.dispose()


async def _mark_document_after_error(
    *,
    session_factory: async_sessionmaker[AsyncSession],
    doc_uuid: uuid.UUID,
    expected_version: int,
    claim_token: uuid.UUID,
    next_status: DocumentStatus,
    message: str,
) -> None:
    """Safely record failure or retry state only if this worker still owns the version/claim."""
    async with session_factory() as session:
        repo = DocumentRepository(session)
        doc = await repo.get_by_id_unscoped_for_update(doc_uuid)
        if doc is None:
            return
        if doc.processing_version != expected_version:
            return
        if doc.processing_claim_token not in (claim_token, None):
            return

        doc.status = next_status.value
        doc.error_message = message[:1000]
        doc.processing_lease_expires_at = None
        doc.processing_claim_token = None
        await session.commit()


async def process_document_async(
    document_id: str,
    expected_version: int,
    *,
    session_factory: async_sessionmaker[AsyncSession],
    storage_service: StorageService | None = None,
    extraction_service: DocumentExtractionService | None = None,
    chunking_service: ChunkingService | None = None,
    embedding_provider: EmbeddingProvider | None = None,
    lease_seconds: int | None = None,
    now_fn: Callable[[], datetime] = _utc_now,
    will_retry: bool = False,
) -> WorkerOutcome:
    """Execute the 3-phase idempotent document ingestion lifecycle."""
    settings = get_settings()
    doc_uuid = uuid.UUID(str(document_id))
    claim_token = uuid.uuid4()
    resolved_lease = (
        lease_seconds
        if lease_seconds is not None
        else settings.DOCUMENT_PROCESSING_LEASE_SECONDS
    )

    storage = storage_service or StorageService()
    extractor = extraction_service or DocumentExtractionService()
    chunker = chunking_service or ChunkingService()

    # ------------------------------------------------------------------
    # Phase 1: Claim document under SELECT ... FOR UPDATE (short TX)
    # ------------------------------------------------------------------
    async with session_factory() as session:
        repo = DocumentRepository(session)
        doc: Document | None = await repo.get_by_id_unscoped_for_update(doc_uuid)
        if doc is None:
            logger.info("Document %s no longer exists; skipping task.", doc_uuid)
            return WorkerOutcome(
                status="deleted",
                document_id=str(doc_uuid),
                expected_version=expected_version,
            )

        if doc.processing_version != expected_version:
            logger.info(
                "Stale task for document %s (expected v%s, current v%s); skipping.",
                doc_uuid,
                expected_version,
                doc.processing_version,
            )
            return WorkerOutcome(
                status="stale_version",
                document_id=str(doc_uuid),
                expected_version=expected_version,
            )

        if doc.status == DocumentStatus.INDEXED.value:
            return WorkerOutcome(
                status="already_indexed",
                document_id=str(doc_uuid),
                expected_version=expected_version,
                chunk_count=doc.chunk_count,
            )

        now = now_fn()
        if (
            doc.status == DocumentStatus.PROCESSING.value
            and doc.processing_lease_expires_at is not None
            and _ensure_aware(doc.processing_lease_expires_at) > now
        ):
            logger.info(
                "Document %s already has an active lease until %s; skipping duplicate delivery.",
                doc_uuid,
                doc.processing_lease_expires_at.isoformat(),
            )
            return WorkerOutcome(
                status="lease_active",
                document_id=str(doc_uuid),
                expected_version=expected_version,
            )

        doc.status = DocumentStatus.PROCESSING.value
        doc.error_message = None
        doc.processing_started_at = now
        doc.processing_lease_expires_at = now + timedelta(seconds=resolved_lease)
        doc.processing_claim_token = claim_token
        await session.commit()

        org_id = doc.organization_id
        file_key = doc.file_key
        mime_type = doc.mime_type
        expected_dim = doc.embedding_dimension
        filename = Path(file_key).name or f"{doc_uuid}"

    # ------------------------------------------------------------------
    # Phase 2: External I/O (S3 download, extraction, chunking, Gemini)
    # ZERO DB locks or transactions held during this phase.
    # ------------------------------------------------------------------
    try:
        try:
            raw_bytes = await storage.download_bytes(file_key)
        except StorageError as exc:
            if exc.code in _PERMANENT_STORAGE_CODES:
                raise PermanentProcessingError(
                    f"Source file unavailable in object storage ({exc.code})."
                ) from exc
            raise TransientProcessingError(str(exc)) from exc

        try:
            extracted = await extractor.extract(
                filename=filename,
                content=raw_bytes,
                declared_mime_type=mime_type,
            )
        except DocumentExtractionError as exc:
            raise PermanentProcessingError(str(exc)) from exc

        chunks: list[TextChunk] = chunker.chunk_document(extracted)
        if not chunks:
            raise PermanentProcessingError("Document yielded zero text chunks after extraction.")

        try:
            embedder = embedding_provider or get_embedding_provider(settings)
        except AIConfigurationError as exc:
            raise PermanentProcessingError(str(exc)) from exc

        if embedder.dimension != expected_dim:
            raise PermanentProcessingError(
                f"Configured embedding dimension {embedder.dimension} does not match document dimension {expected_dim}."
            )

        try:
            vectors = await embedder.embed_documents([c.content for c in chunks])
        except (AIRateLimitError, AITimeoutError) as exc:
            raise TransientProcessingError(str(exc)) from exc
        except InvalidEmbeddingResponseError as exc:
            raise PermanentProcessingError(str(exc)) from exc
        except AIProviderError as exc:
            if exc.status_code is not None and 400 <= exc.status_code < 500:
                raise PermanentProcessingError(str(exc)) from exc
            raise TransientProcessingError(str(exc)) from exc

        if len(vectors) != len(chunks):
            raise PermanentProcessingError(
                f"Embedding provider returned {len(vectors)} vectors for {len(chunks)} chunks."
            )
        for idx, vec in enumerate(vectors):
            if len(vec) != expected_dim:
                raise PermanentProcessingError(
                    f"Vector at chunk {idx} has {len(vec)} dimensions; expected {expected_dim}."
                )

    except PermanentProcessingError as exc:
        logger.warning(
            "Permanent error processing document %s v%s: %s",
            doc_uuid,
            expected_version,
            exc,
        )
        await _mark_document_after_error(
            session_factory=session_factory,
            doc_uuid=doc_uuid,
            expected_version=expected_version,
            claim_token=claim_token,
            next_status=DocumentStatus.FAILED,
            message=str(exc),
        )
        return WorkerOutcome(
            status="failed",
            document_id=str(doc_uuid),
            expected_version=expected_version,
            detail=str(exc),
        )
    except TransientProcessingError as exc:
        logger.warning(
            "Transient error processing document %s v%s (will_retry=%s): %s",
            doc_uuid,
            expected_version,
            will_retry,
            exc,
        )
        await _mark_document_after_error(
            session_factory=session_factory,
            doc_uuid=doc_uuid,
            expected_version=expected_version,
            claim_token=claim_token,
            next_status=DocumentStatus.PENDING if will_retry else DocumentStatus.FAILED,
            message=(
                f"Retry scheduled after transient error: {exc}"
                if will_retry
                else f"Indexing failed after retries: {exc}"
            ),
        )
        raise

    # ------------------------------------------------------------------
    # Phase 3: Atomic Persistence under SELECT ... FOR UPDATE
    # ------------------------------------------------------------------
    try:
        async with session_factory() as session:
            repo = DocumentRepository(session)
            doc = await repo.get_by_id_unscoped_for_update(doc_uuid)
            if doc is None:
                logger.info(
                    "Document %s was deleted while processing; aborting chunk persistence.",
                    doc_uuid,
                )
                return WorkerOutcome(
                    status="deleted_during_processing",
                    document_id=str(doc_uuid),
                    expected_version=expected_version,
                )

            if doc.processing_version != expected_version:
                logger.info(
                    "Document %s superseded during processing (expected v%s, current v%s); aborting.",
                    doc_uuid,
                    expected_version,
                    doc.processing_version,
                )
                return WorkerOutcome(
                    status="superseded_before_commit",
                    document_id=str(doc_uuid),
                    expected_version=expected_version,
                )

            if doc.processing_claim_token != claim_token:
                logger.info(
                    "Document %s lease reclaimed by another worker; aborting stale commit.",
                    doc_uuid,
                )
                return WorkerOutcome(
                    status="claim_lost",
                    document_id=str(doc_uuid),
                    expected_version=expected_version,
                )

            await repo.delete_chunks_for_document(doc.id)

            chunk_models = [
                DocumentChunk(
                    document_id=doc.id,
                    organization_id=org_id,
                    chunk_index=chunk.chunk_index,
                    content=chunk.content,
                    char_count=chunk.char_count,
                    token_count=None,
                    page_number=chunk.page_number,
                    page_end=chunk.page_end,
                    embedding_provider=embedder.provider_name,
                    embedding_model=embedder.model_name,
                    embedding_dimension=embedder.dimension,
                    embedding=vector,
                )
                for chunk, vector in zip(chunks, vectors, strict=True)
            ]
            await repo.bulk_insert_chunks(chunk_models)

            finish_now = now_fn()
            doc.chunk_count = len(chunk_models)
            doc.indexed_at = finish_now
            doc.status = DocumentStatus.INDEXED.value
            doc.error_message = None
            doc.processing_lease_expires_at = None
            doc.processing_claim_token = None
            doc.embedding_provider = embedder.provider_name
            doc.embedding_model = embedder.model_name
            doc.embedding_dimension = embedder.dimension

            await session.commit()
            logger.info(
                "Indexed document %s v%s (%s chunks).",
                doc_uuid,
                expected_version,
                len(chunk_models),
            )
            return WorkerOutcome(
                status="indexed",
                document_id=str(doc_uuid),
                expected_version=expected_version,
                chunk_count=len(chunk_models),
            )
    except (OperationalError, IntegrityError, SQLAlchemyError) as exc:
        logger.warning(
            "Database persistence failed for document %s v%s: %s",
            doc_uuid,
            expected_version,
            exc.__class__.__name__,
        )
        await _mark_document_after_error(
            session_factory=session_factory,
            doc_uuid=doc_uuid,
            expected_version=expected_version,
            claim_token=claim_token,
            next_status=DocumentStatus.PENDING if will_retry else DocumentStatus.FAILED,
            message=(
                f"Retrying after database error: {exc.__class__.__name__}"
                if will_retry
                else f"Database error persisting chunks: {exc.__class__.__name__}"
            ),
        )
        raise TransientProcessingError(
            f"Database error persisting chunks: {exc.__class__.__name__}"
        ) from exc


async def reconcile_documents_and_storage_async(
    *,
    session_factory: async_sessionmaker[AsyncSession],
    storage_service: StorageService | None = None,
    dispatch_fn: Callable[[str, int], None] | None = None,
    now_fn: Callable[[], datetime] = _utc_now,
) -> dict[str, int]:
    """Recover missed/expired document tasks and retry pending S3 orphan deletions."""
    settings = get_settings()
    storage = storage_service or StorageService()
    now = now_fn()
    pending_cutoff = now - timedelta(
        seconds=settings.DOCUMENT_DISPATCH_RECOVERY_AGE_SECONDS
    )

    requeued_docs = 0
    resolved_cleanups = 0
    failed_cleanups = 0

    async with session_factory() as session:
        repo = DocumentRepository(session)
        recoverable = await repo.list_recoverable_documents(
            pending_cutoff=pending_cutoff,
            now=now,
        )
        cleanups = await repo.list_pending_storage_cleanups(now=now)

        cleanup_items = [(rec.id, rec.file_key) for rec in cleanups]
        doc_items = [(str(doc.id), doc.processing_version) for doc in recoverable]

    for doc_id_str, version in doc_items:
        try:
            if dispatch_fn is not None:
                dispatch_fn(doc_id_str, version)
            else:
                process_document_task.delay(doc_id_str, version)
            requeued_docs += 1
        except Exception as exc:
            logger.warning(
                "Reconciliation dispatch failed for document %s v%s: %s",
                doc_id_str,
                version,
                exc,
            )

    for cleanup_id, file_key in cleanup_items:
        delete_error: str | None = None
        try:
            await storage.delete_object(file_key)
        except StorageError as exc:
            delete_error = str(exc)
            failed_cleanups += 1
        else:
            resolved_cleanups += 1

        async with session_factory() as session:
            repo = DocumentRepository(session)
            rec = await session.get(StorageCleanupRecord, cleanup_id)
            if rec is None or rec.resolved_at is not None:
                continue
            if delete_error is None:
                await repo.mark_cleanup_resolved(rec, now_fn())
            else:
                await repo.mark_cleanup_retry(rec, error=delete_error, now=now_fn())
            await session.commit()

    return {
        "requeued_documents": requeued_docs,
        "resolved_cleanups": resolved_cleanups,
        "failed_cleanups": failed_cleanups,
    }


def dispatch_document_processing(document_id: str, expected_version: int) -> None:
    """Enqueue the background Celery task for a specific document processing version."""
    process_document_task.delay(document_id, expected_version)


@celery_app.task(
    bind=True,
    name="app.workers.document_tasks.process_document",
    max_retries=get_settings().CELERY_TASK_MAX_RETRIES,
)
def process_document_task(
    self: Any,
    document_id: str,
    expected_version: int,
) -> dict[str, Any]:
    """Celery entrypoint for processing an uploaded document version."""
    retries_used = int(getattr(self.request, "retries", 0) or 0)
    max_retries = int(
        getattr(self, "max_retries", get_settings().CELERY_TASK_MAX_RETRIES) or 0
    )
    will_retry = retries_used < max_retries

    async def _run() -> WorkerOutcome:
        async with _create_worker_session_factory() as session_factory:
            return await process_document_async(
                document_id,
                expected_version,
                session_factory=session_factory,
                will_retry=will_retry,
            )

    try:
        outcome = asyncio.run(_run())
        return {
            "status": outcome.status,
            "document_id": outcome.document_id,
            "expected_version": outcome.expected_version,
            "chunk_count": outcome.chunk_count,
            "detail": outcome.detail,
        }
    except TransientProcessingError as exc:
        if will_retry:
            backoff_cap = get_settings().CELERY_TASK_RETRY_BACKOFF_MAX_SECONDS
            countdown = min(backoff_cap, 5 * (2**retries_used))
            raise self.retry(exc=exc, countdown=countdown)
        return {
            "status": "failed",
            "document_id": document_id,
            "expected_version": expected_version,
            "chunk_count": 0,
            "detail": str(exc),
        }


@celery_app.task(name="app.workers.document_tasks.reconcile_documents_and_storage")
def reconcile_documents_and_storage_task() -> dict[str, int]:
    """Celery entrypoint for recovering missed dispatches, expired leases, and orphan S3 objects."""

    async def _run() -> dict[str, int]:
        async with _create_worker_session_factory() as session_factory:
            return await reconcile_documents_and_storage_async(
                session_factory=session_factory,
            )

    return asyncio.run(_run())
