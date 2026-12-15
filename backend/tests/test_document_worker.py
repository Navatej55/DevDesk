import asyncio
import io
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import pytest
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.core.security import hash_password
from app.models.document import (
    Document,
    DocumentChunk,
    DocumentStatus,
    StorageCleanupRecord,
)
from app.models.user import User
from app.repositories.document_repository import DocumentRepository
from app.repositories.organization_repository import OrganizationRepository
from app.services.ai import AIRateLimitError, InvalidEmbeddingResponseError
from app.services.chunking_service import ChunkingService
from app.services.storage_service import StorageError
from app.workers.document_tasks import (
    TransientProcessingError,
    process_document_async,
    reconcile_documents_and_storage_async,
)


def _build_minimal_pdf(pages_text: list[str]) -> bytes:
    """Build a valid multi-page PDF locally for worker ingestion tests."""
    objects: list[bytes] = []
    num_pages = len(pages_text)
    page_obj_ids = [4 + (i * 2) for i in range(num_pages)]

    objects.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    kids = " ".join(f"{pid} 0 R" for pid in page_obj_ids).encode("ascii")
    objects.append(
        b"<< /Type /Pages /Kids ["
        + kids
        + b"] /Count "
        + str(num_pages).encode("ascii")
        + b" >>"
    )
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")

    for i, text in enumerate(pages_text):
        page_id = 4 + (i * 2)
        content_id = page_id + 1
        escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        stream_data = f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET".encode("latin-1")
        objects.append(
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents {content_id} 0 R >>".encode(
                "ascii"
            )
        )
        objects.append(
            f"<< /Length {len(stream_data)} >>\nstream\n".encode("ascii")
            + stream_data
            + b"\nendstream"
        )

    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for idx, obj in enumerate(objects, start=1):
        offsets.append(buf.tell())
        buf.write(f"{idx} 0 obj\n".encode("ascii"))
        buf.write(obj)
        buf.write(b"\nendobj\n")
    xref_pos = buf.tell()
    buf.write(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    buf.write(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.write(f"{off:010d} 00000 n \n".encode("ascii"))
    buf.write(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "ascii"
        )
    )
    return buf.getvalue()


class _WorkerFakeStorage:
    def __init__(self, initial: dict[str, bytes] | None = None) -> None:
        self.files: dict[str, bytes] = dict(initial or {})
        self.download_error: StorageError | None = None
        self.fail_delete = False
        self.deleted: list[str] = []

    async def download_bytes(self, key: str) -> bytes:
        if self.download_error is not None:
            raise self.download_error
        if key not in self.files:
            raise StorageError("Object missing", code="NoSuchKey")
        return self.files[key]

    async def delete_object(self, key: str) -> None:
        if self.fail_delete:
            raise StorageError("S3 delete transient error", code="500")
        self.deleted.append(key)
        self.files.pop(key, None)


class _MockEmbeddingProvider:
    provider_name = "gemini"
    model_name = "gemini-embedding-2"
    dimension = 1536

    def __init__(
        self,
        *,
        error: Exception | None = None,
        bad_dim: int | None = None,
        entered_event: asyncio.Event | None = None,
        proceed_event: asyncio.Event | None = None,
    ) -> None:
        self.error = error
        self.bad_dim = bad_dim
        self.entered_event = entered_event
        self.proceed_event = proceed_event
        self.calls: list[list[str]] = []

    async def embed_documents(self, texts: Any) -> list[list[float]]:
        batch = list(texts)
        self.calls.append(batch)
        if self.entered_event is not None:
            self.entered_event.set()
        if self.proceed_event is not None:
            await self.proceed_event.wait()
        if self.error is not None:
            raise self.error
        dims = self.bad_dim or self.dimension
        return [[0.01 + (idx * 0.001)] * dims for idx in range(len(batch))]

    async def embed_query(self, text: str) -> list[float]:
        return [0.05] * self.dimension


async def _create_org_and_user(
    session_factory: async_sessionmaker[AsyncSession],
) -> tuple[uuid.UUID, uuid.UUID]:
    async with session_factory() as db:
        user = User(
            email=f"wk-{uuid.uuid4().hex[:8]}@example.com",
            hashed_password=hash_password("StrongPassword123!"),
            full_name="Worker Tester",
        )
        db.add(user)
        await db.flush()
        org, _ = await OrganizationRepository(db).create_with_owner(
            name="Worker Org",
            slug=f"wk-org-{uuid.uuid4().hex[:8]}",
            owner_id=user.id,
        )
        await db.commit()
        return org.id, user.id


async def _create_doc_row(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    org_id: uuid.UUID,
    user_id: uuid.UUID,
    filename: str,
    mime_type: str,
    size_bytes: int,
    status: DocumentStatus = DocumentStatus.PENDING,
) -> Document:
    doc_id = uuid.uuid4()
    file_key = f"orgs/{org_id}/documents/{doc_id}/{filename}"
    async with session_factory() as db:
        doc = await DocumentRepository(db).create(
            document_id=doc_id,
            organization_id=org_id,
            project_id=None,
            title=filename,
            file_key=file_key,
            mime_type=mime_type,
            file_size_bytes=size_bytes,
            embedding_provider="gemini",
            embedding_model="gemini-embedding-2",
            embedding_dimension=1536,
            uploaded_by=user_id,
        )
        doc.status = status.value
        await db.commit()
        return doc


async def _cleanup_org_and_user(
    session_factory: async_sessionmaker[AsyncSession],
    org_id: uuid.UUID | None,
    user_id: uuid.UUID | None,
) -> None:
    async with session_factory() as db:
        if org_id is not None:
            await db.execute(
                delete(StorageCleanupRecord).where(
                    StorageCleanupRecord.organization_id == org_id
                )
            )
            org_obj = await OrganizationRepository(db).get_by_id(org_id)
            if org_obj is not None:
                await OrganizationRepository(db).delete(org_obj)
            await db.execute(
                delete(StorageCleanupRecord).where(
                    StorageCleanupRecord.organization_id == org_id
                )
            )
        if user_id is not None:
            user_obj = await db.get(User, user_id)
            if user_obj is not None:
                await db.delete(user_obj)
        await db.commit()


@pytest.mark.asyncio
async def test_worker_ingestion_success_failures_rollback_and_reconciliation() -> None:
    """Verify PDF/MD ingestion, error classification, partial DB rollback, lease recovery, and S3 cleanup."""
    settings = get_settings()
    engine = create_async_engine(settings.DATABASE_URL, poolclass=NullPool)
    session_factory = async_sessionmaker(
        bind=engine, class_=AsyncSession, expire_on_commit=False
    )

    org_id: uuid.UUID | None = None
    user_id: uuid.UUID | None = None

    try:
        org_id, user_id = await _create_org_and_user(session_factory)

        # 1. Valid multi-page PDF ingestion
        pdf_bytes = _build_minimal_pdf(
            [
                "Page 1 authentication architecture uses short-lived JWT tokens.",
                "Page 2 refresh rotation revokes compromised token families.",
            ]
        )
        pdf_doc = await _create_doc_row(
            session_factory,
            org_id=org_id,
            user_id=user_id,
            filename="auth.pdf",
            mime_type="application/pdf",
            size_bytes=len(pdf_bytes),
        )
        storage = _WorkerFakeStorage({pdf_doc.file_key: pdf_bytes})
        embedder = _MockEmbeddingProvider()

        outcome = await process_document_async(
            str(pdf_doc.id),
            1,
            session_factory=session_factory,
            storage_service=storage,  # type: ignore[arg-type]
            embedding_provider=embedder,
            chunking_service=ChunkingService(chunk_size=120, chunk_overlap=20),
        )
        assert outcome.status == "indexed"
        assert outcome.chunk_count >= 1

        async with session_factory() as db:
            loaded = await db.get(Document, pdf_doc.id)
            assert loaded is not None
            assert loaded.status == "indexed"
            assert loaded.chunk_count == outcome.chunk_count
            assert loaded.indexed_at is not None
            chunks = (
                await db.execute(
                    select(DocumentChunk)
                    .where(DocumentChunk.document_id == pdf_doc.id)
                    .order_by(DocumentChunk.chunk_index.asc())
                )
            ).scalars().all()
            assert len(chunks) == outcome.chunk_count
            assert chunks[0].page_number == 1
            assert chunks[0].char_count == len(chunks[0].content)
            assert len(chunks[0].embedding) == 1536  # type: ignore[arg-type]

        # 2. Markdown ingestion
        md_bytes = b"# Auth Architecture\n\nUses PostgreSQL and Redis."
        md_doc = await _create_doc_row(
            session_factory,
            org_id=org_id,
            user_id=user_id,
            filename="guide.md",
            mime_type="text/markdown",
            size_bytes=len(md_bytes),
        )
        storage.files[md_doc.file_key] = md_bytes
        md_out = await process_document_async(
            str(md_doc.id),
            1,
            session_factory=session_factory,
            storage_service=storage,  # type: ignore[arg-type]
            embedding_provider=_MockEmbeddingProvider(),
        )
        assert md_out.status == "indexed"
        assert md_out.chunk_count == 1

        # 3. Permanent failure: corrupt PDF -> status='failed' immediately
        bad_doc = await _create_doc_row(
            session_factory,
            org_id=org_id,
            user_id=user_id,
            filename="corrupt.pdf",
            mime_type="application/pdf",
            size_bytes=20,
        )
        storage.files[bad_doc.file_key] = b"%PDF-1.4 broken"
        bad_out = await process_document_async(
            str(bad_doc.id),
            1,
            session_factory=session_factory,
            storage_service=storage,  # type: ignore[arg-type]
            embedding_provider=_MockEmbeddingProvider(),
        )
        assert bad_out.status == "failed"

        # 4. Empty TXT -> status='failed'
        empty_doc = await _create_doc_row(
            session_factory,
            org_id=org_id,
            user_id=user_id,
            filename="empty.txt",
            mime_type="text/plain",
            size_bytes=3,
        )
        storage.files[empty_doc.file_key] = b"   "
        empty_out = await process_document_async(
            str(empty_doc.id),
            1,
            session_factory=session_factory,
            storage_service=storage,  # type: ignore[arg-type]
            embedding_provider=_MockEmbeddingProvider(),
        )
        assert empty_out.status == "failed"

        # 5. Embedding permanent mismatch vs transient rate limit retry & exhaustion
        perm_emb_doc = await _create_doc_row(
            session_factory,
            org_id=org_id,
            user_id=user_id,
            filename="perm.txt",
            mime_type="text/plain",
            size_bytes=30,
        )
        storage.files[perm_emb_doc.file_key] = b"Valid content for embedding check."
        perm_out = await process_document_async(
            str(perm_emb_doc.id),
            1,
            session_factory=session_factory,
            storage_service=storage,  # type: ignore[arg-type]
            embedding_provider=_MockEmbeddingProvider(
                error=InvalidEmbeddingResponseError("dim mismatch")
            ),
        )
        assert perm_out.status == "failed"

        rl_doc = await _create_doc_row(
            session_factory,
            org_id=org_id,
            user_id=user_id,
            filename="retry.txt",
            mime_type="text/plain",
            size_bytes=30,
        )
        storage.files[rl_doc.file_key] = b"Valid content for retry check."
        with pytest.raises(TransientProcessingError):
            await process_document_async(
                str(rl_doc.id),
                1,
                session_factory=session_factory,
                storage_service=storage,  # type: ignore[arg-type]
                embedding_provider=_MockEmbeddingProvider(
                    error=AIRateLimitError("429 quota")
                ),
                will_retry=True,
            )
        async with session_factory() as db:
            d = await db.get(Document, rl_doc.id)
            assert d is not None and d.status == "pending"

        # S3 transient download failure -> exhausts retries -> status='failed'
        s3_err_storage = _WorkerFakeStorage()
        s3_err_storage.download_error = StorageError("Network timeout", code="500")
        with pytest.raises(TransientProcessingError):
            await process_document_async(
                str(rl_doc.id),
                1,
                session_factory=session_factory,
                storage_service=s3_err_storage,  # type: ignore[arg-type]
                embedding_provider=_MockEmbeddingProvider(),
                will_retry=False,
            )
        async with session_factory() as db:
            d = await db.get(Document, rl_doc.id)
            assert d is not None and d.status == "failed"

        # 6. Partial DB persistence failure rolls back chunks & never sets indexed
        rb_doc = await _create_doc_row(
            session_factory,
            org_id=org_id,
            user_id=user_id,
            filename="rollback.txt",
            mime_type="text/plain",
            size_bytes=30,
        )
        storage.files[rb_doc.file_key] = b"Content that triggers DB error on commit."

        original_bulk = DocumentRepository.bulk_insert_chunks

        async def _broken_bulk(self: Any, chunks: Any) -> None:
            raise OperationalError("INSERT", {}, Exception("simulated DB crash"))

        DocumentRepository.bulk_insert_chunks = _broken_bulk  # type: ignore[method-assign]
        try:
            with pytest.raises(TransientProcessingError):
                await process_document_async(
                    str(rb_doc.id),
                    1,
                    session_factory=session_factory,
                    storage_service=storage,  # type: ignore[arg-type]
                    embedding_provider=_MockEmbeddingProvider(),
                    will_retry=False,
                )
        finally:
            DocumentRepository.bulk_insert_chunks = original_bulk  # type: ignore[method-assign]

        async with session_factory() as db:
            d = await db.get(Document, rb_doc.id)
            assert d is not None and d.status == "failed"
            leftover = (
                await db.execute(
                    select(DocumentChunk).where(DocumentChunk.document_id == rb_doc.id)
                )
            ).scalars().all()
            assert leftover == []

        # 7. Reconciliation: recovers expired processing lease + orphan S3 cleanup record
        lease_doc = await _create_doc_row(
            session_factory,
            org_id=org_id,
            user_id=user_id,
            filename="stale-lease.txt",
            mime_type="text/plain",
            size_bytes=20,
            status=DocumentStatus.PROCESSING,
        )
        orphan_key = f"orgs/{org_id}/documents/{uuid.uuid4()}/orphan.txt"
        storage.files[orphan_key] = b"orphan"
        now = datetime.now(timezone.utc)
        async with session_factory() as db:
            d = await db.get(Document, lease_doc.id)
            assert d is not None
            d.processing_lease_expires_at = now - timedelta(seconds=10)
            await DocumentRepository(db).enqueue_storage_cleanup(
                organization_id=org_id,
                file_key=orphan_key,
                reason="post_delete_s3_failed",
                last_error="old err",
                next_retry_at=now - timedelta(seconds=5),
            )
            await db.commit()

        dispatched: list[tuple[str, int]] = []
        rec_stats = await reconcile_documents_and_storage_async(
            session_factory=session_factory,
            storage_service=storage,  # type: ignore[arg-type]
            dispatch_fn=lambda doc_id, ver: dispatched.append((doc_id, ver)),
        )
        assert (str(lease_doc.id), 1) in dispatched
        assert rec_stats["resolved_cleanups"] >= 1
        assert orphan_key in storage.deleted
    finally:
        await _cleanup_org_and_user(session_factory, org_id, user_id)
        await engine.dispose()


@pytest.mark.asyncio
async def test_real_postgresql_worker_concurrency_leases_and_unique_constraints() -> None:
    """Real PostgreSQL concurrency tests for duplicate tasks, mid-flight reindex, mid-flight delete, lease takeover, and unique chunk index."""
    settings = get_settings()
    engine = create_async_engine(settings.DATABASE_URL, poolclass=NullPool)
    session_factory = async_sessionmaker(
        bind=engine, class_=AsyncSession, expire_on_commit=False
    )

    org_id: uuid.UUID | None = None
    user_id: uuid.UUID | None = None

    try:
        org_id, user_id = await _create_org_and_user(session_factory)

        # ------------------------------------------------------------------
        # Scenario 1: Two workers receive the exact same task simultaneously
        # ------------------------------------------------------------------
        doc_dup = await _create_doc_row(
            session_factory,
            org_id=org_id,
            user_id=user_id,
            filename="concurrent-dup.txt",
            mime_type="text/plain",
            size_bytes=60,
        )
        storage = _WorkerFakeStorage(
            {doc_dup.file_key: b"Concurrent worker delivery deduplication test content."}
        )
        res_a, res_b = await asyncio.gather(
            process_document_async(
                str(doc_dup.id),
                1,
                session_factory=session_factory,
                storage_service=storage,  # type: ignore[arg-type]
                embedding_provider=_MockEmbeddingProvider(),
            ),
            process_document_async(
                str(doc_dup.id),
                1,
                session_factory=session_factory,
                storage_service=storage,  # type: ignore[arg-type]
                embedding_provider=_MockEmbeddingProvider(),
            ),
        )
        statuses = {res_a.status, res_b.status}
        assert "indexed" in statuses
        assert statuses & {"lease_active", "already_indexed"}

        async with session_factory() as db:
            chunks = (
                await db.execute(
                    select(DocumentChunk).where(DocumentChunk.document_id == doc_dup.id)
                )
            ).scalars().all()
            assert len(chunks) == 1

        # ------------------------------------------------------------------
        # Scenario 2: Reindex while old Worker v1 is mid-embedding in Gemini
        # ------------------------------------------------------------------
        doc_re = await _create_doc_row(
            session_factory,
            org_id=org_id,
            user_id=user_id,
            filename="reindex-race.txt",
            mime_type="text/plain",
            size_bytes=50,
        )
        storage.files[doc_re.file_key] = b"Version 1 old file text."

        v1_entered = asyncio.Event()
        v1_proceed = asyncio.Event()
        v1_task = asyncio.create_task(
            process_document_async(
                str(doc_re.id),
                1,
                session_factory=session_factory,
                storage_service=storage,  # type: ignore[arg-type]
                embedding_provider=_MockEmbeddingProvider(
                    entered_event=v1_entered,
                    proceed_event=v1_proceed,
                ),
            )
        )
        await v1_entered.wait()

        # Meanwhile, simulate an independent DB reindex transaction bumping version -> 2
        async with session_factory() as db:
            locked_doc = await DocumentRepository(db).get_by_id(
                doc_re.id, org_id, for_update=True
            )
            assert locked_doc is not None
            locked_doc.processing_version = 2
            locked_doc.status = DocumentStatus.PENDING.value
            locked_doc.processing_lease_expires_at = None
            locked_doc.processing_claim_token = None
            await db.commit()

        # Update file and finish v2 worker
        storage.files[doc_re.file_key] = b"Version 2 updated file text for indexing."
        v2_res = await process_document_async(
            str(doc_re.id),
            2,
            session_factory=session_factory,
            storage_service=storage,  # type: ignore[arg-type]
            embedding_provider=_MockEmbeddingProvider(),
        )
        assert v2_res.status == "indexed"

        # Now release stale Worker v1 -> must abort cleanly without overwriting v2 chunks!
        v1_proceed.set()
        v1_res = await v1_task
        assert v1_res.status == "superseded_before_commit"

        async with session_factory() as db:
            final_doc = await db.get(Document, doc_re.id)
            assert final_doc is not None
            assert final_doc.processing_version == 2
            assert final_doc.status == "indexed"
            chunks = (
                await db.execute(
                    select(DocumentChunk).where(DocumentChunk.document_id == doc_re.id)
                )
            ).scalars().all()
            assert len(chunks) == 1
            assert "Version 2" in chunks[0].content

        # ------------------------------------------------------------------
        # Scenario 3: Delete while Worker is mid-embedding
        # ------------------------------------------------------------------
        doc_del = await _create_doc_row(
            session_factory,
            org_id=org_id,
            user_id=user_id,
            filename="delete-race.txt",
            mime_type="text/plain",
            size_bytes=40,
        )
        storage.files[doc_del.file_key] = b"File that gets deleted mid-flight."
        del_entered = asyncio.Event()
        del_proceed = asyncio.Event()
        del_task = asyncio.create_task(
            process_document_async(
                str(doc_del.id),
                1,
                session_factory=session_factory,
                storage_service=storage,  # type: ignore[arg-type]
                embedding_provider=_MockEmbeddingProvider(
                    entered_event=del_entered,
                    proceed_event=del_proceed,
                ),
            )
        )
        await del_entered.wait()

        async with session_factory() as db:
            d = await DocumentRepository(db).get_by_id(doc_del.id, org_id, for_update=True)
            assert d is not None
            await DocumentRepository(db).delete(d)
            await db.commit()

        del_proceed.set()
        del_res = await del_task
        assert del_res.status == "deleted_during_processing"

        async with session_factory() as db:
            orphan_chunks = (
                await db.execute(
                    select(DocumentChunk).where(DocumentChunk.document_id == doc_del.id)
                )
            ).scalars().all()
            assert orphan_chunks == []

        # ------------------------------------------------------------------
        # Scenario 4: Lease expiration takeover while Worker A is slow
        # ------------------------------------------------------------------
        doc_lease = await _create_doc_row(
            session_factory,
            org_id=org_id,
            user_id=user_id,
            filename="lease-race.txt",
            mime_type="text/plain",
            size_bytes=40,
        )
        storage.files[doc_lease.file_key] = b"Lease takeover document text."
        lease_entered = asyncio.Event()
        lease_proceed = asyncio.Event()
        t_claim = datetime.now(timezone.utc)
        slow_task = asyncio.create_task(
            process_document_async(
                str(doc_lease.id),
                1,
                session_factory=session_factory,
                storage_service=storage,  # type: ignore[arg-type]
                embedding_provider=_MockEmbeddingProvider(
                    entered_event=lease_entered,
                    proceed_event=lease_proceed,
                ),
                lease_seconds=1,
                now_fn=lambda: t_claim,
            )
        )
        await lease_entered.wait()

        # Worker B wakes up after lease expired (t_claim + 5s)
        fast_res = await process_document_async(
            str(doc_lease.id),
            1,
            session_factory=session_factory,
            storage_service=storage,  # type: ignore[arg-type]
            embedding_provider=_MockEmbeddingProvider(),
            lease_seconds=60,
            now_fn=lambda: t_claim + timedelta(seconds=5),
        )
        assert fast_res.status == "indexed"

        lease_proceed.set()
        slow_res = await slow_task
        assert slow_res.status == "claim_lost"

        # ------------------------------------------------------------------
        # Scenario 5: DB UNIQUE(document_id, chunk_index) enforcement
        # ------------------------------------------------------------------
        async with session_factory() as db:
            dup_chunk = DocumentChunk(
                document_id=doc_dup.id,
                organization_id=org_id,
                chunk_index=0,
                content="duplicate chunk",
                embedding_provider="gemini",
                embedding_model="gemini-embedding-2",
                embedding_dimension=1536,
                embedding=[0.01] * 1536,
            )
            db.add(dup_chunk)
            with pytest.raises(IntegrityError):
                await db.flush()
            await db.rollback()
    finally:
        await _cleanup_org_and_user(session_factory, org_id, user_id)
        await engine.dispose()
