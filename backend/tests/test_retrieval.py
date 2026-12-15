from collections.abc import AsyncGenerator
import math
import uuid
from datetime import datetime, timezone

import pytest
import pytest_asyncio
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.core.security import hash_password
from app.models.document import Document, DocumentChunk, DocumentStatus
from app.models.organization import Membership, MembershipRole, Organization
from app.models.project import Project
from app.models.user import User
from app.repositories.retrieval_repository import RetrievalRepository, RetrievedChunkRecord
from app.services.retrieval_service import RetrievalService, compute_rrf_scores


def _unit_vec(weights: dict[int, float], dim: int = 1536) -> list[float]:
    vec = [0.0] * dim
    norm_sq = sum(w * w for w in weights.values())
    norm = math.sqrt(norm_sq) if norm_sq > 0 else 1.0
    for axis, val in weights.items():
        vec[axis] = val / norm
    return vec


@pytest_asyncio.fixture
async def pg_session() -> AsyncGenerator[AsyncSession, None]:
    """Isolated PostgreSQL session rolled back cleanly after each retrieval test."""
    settings = get_settings()
    engine = create_async_engine(settings.DATABASE_URL, poolclass=NullPool)
    async with engine.connect() as conn:
        tx = await conn.begin()
        session = AsyncSession(
            bind=conn,
            expire_on_commit=False,
            join_transaction_mode="create_savepoint",
        )
        try:
            yield session
        finally:
            await session.close()
            await tx.rollback()
    await engine.dispose()


async def _seed_org_corpus(
    db: AsyncSession,
    *,
    slug_prefix: str,
) -> dict[str, uuid.UUID]:
    suffix = uuid.uuid4().hex[:8]
    user = User(
        id=uuid.uuid4(),
        email=f"{slug_prefix}-{suffix}@example.com",
        full_name=f"{slug_prefix} Owner",
        hashed_password=hash_password("StrongPassword123!"),
        is_active=True,
    )
    org = Organization(
        id=uuid.uuid4(),
        name=f"Org {slug_prefix} {suffix}",
        slug=f"{slug_prefix}-{suffix}",
    )
    membership = Membership(
        user_id=user.id,
        organization_id=org.id,
        role=MembershipRole.OWNER.value,
    )
    proj_auth = Project(
        id=uuid.uuid4(),
        organization_id=org.id,
        name="Auth Core",
        key="AUTH",
    )
    proj_billing = Project(
        id=uuid.uuid4(),
        organization_id=org.id,
        name="Billing Engine",
        key="BILL",
    )
    db.add_all([user, org, membership, proj_auth, proj_billing])
    await db.flush()

    doc_auth = Document(
        id=uuid.uuid4(),
        organization_id=org.id,
        project_id=proj_auth.id,
        title="Auth Architecture Guide",
        file_key=f"orgs/{org.id}/documents/auth-{suffix}.md",
        mime_type="text/markdown",
        file_size_bytes=512,
        status=DocumentStatus.INDEXED.value,
        processing_version=1,
        chunk_count=2,
        indexed_at=datetime.now(timezone.utc),
        uploaded_by=user.id,
    )
    doc_billing = Document(
        id=uuid.uuid4(),
        organization_id=org.id,
        project_id=proj_billing.id,
        title="Billing Webhook Runbook",
        file_key=f"orgs/{org.id}/documents/bill-{suffix}.md",
        mime_type="text/markdown",
        file_size_bytes=512,
        status=DocumentStatus.INDEXED.value,
        processing_version=1,
        chunk_count=1,
        indexed_at=datetime.now(timezone.utc),
        uploaded_by=user.id,
    )
    doc_pending = Document(
        id=uuid.uuid4(),
        organization_id=org.id,
        project_id=proj_auth.id,
        title="Unindexed Draft Spec",
        file_key=f"orgs/{org.id}/documents/pending-{suffix}.md",
        mime_type="text/markdown",
        file_size_bytes=256,
        status=DocumentStatus.PENDING.value,
        processing_version=1,
        chunk_count=1,
        uploaded_by=user.id,
    )
    db.add_all([doc_auth, doc_billing, doc_pending])
    await db.flush()

    c_auth_jwt = DocumentChunk(
        id=uuid.uuid4(),
        document_id=doc_auth.id,
        organization_id=org.id,
        chunk_index=0,
        content=(
            "JWT access tokens expire in 15 minutes and devdesk_refresh_token cookies "
            "rotate on every POST /api/v1/auth/refresh call."
        ),
        token_count=20,
        char_count=121,
        page_number=1,
        page_end=1,
        embedding=_unit_vec({0: 0.9, 1: 0.4}),
    )
    c_auth_argon = DocumentChunk(
        id=uuid.uuid4(),
        document_id=doc_auth.id,
        organization_id=org.id,
        chunk_index=1,
        content=(
            "Passwords use Argon2id hashing and Redis sliding-window rate limiting "
            "prevents brute-force login credential stuffing attacks."
        ),
        token_count=16,
        char_count=122,
        page_number=2,
        page_end=3,
        embedding=_unit_vec({0: 0.75, 2: 0.66}),
    )
    c_billing = DocumentChunk(
        id=uuid.uuid4(),
        document_id=doc_billing.id,
        organization_id=org.id,
        chunk_index=0,
        content=(
            "Stripe webhook payloads require HMAC-SHA256 signature verification "
            "before updating invoice ledger balances."
        ),
        token_count=13,
        char_count=104,
        page_number=1,
        page_end=1,
        embedding=_unit_vec({3: 1.0}),
    )
    c_pending = DocumentChunk(
        id=uuid.uuid4(),
        document_id=doc_pending.id,
        organization_id=org.id,
        chunk_index=0,
        content="JWT access tokens draft specification not yet indexed for production.",
        token_count=11,
        char_count=69,
        page_number=1,
        page_end=1,
        embedding=_unit_vec({0: 1.0}),
    )
    db.add_all([c_auth_jwt, c_auth_argon, c_billing, c_pending])
    await db.flush()

    return {
        "user_id": user.id,
        "org_id": org.id,
        "proj_auth_id": proj_auth.id,
        "proj_billing_id": proj_billing.id,
        "doc_auth_id": doc_auth.id,
        "doc_billing_id": doc_billing.id,
        "chunk_auth_jwt_id": c_auth_jwt.id,
        "chunk_auth_argon_id": c_auth_argon.id,
        "chunk_billing_id": c_billing.id,
        "chunk_pending_id": c_pending.id,
    }


def test_compute_rrf_scores_fuses_dual_matches_above_single_source_hits() -> None:
    """Chunks appearing in both vector and FTS rankings earn higher fused RRF scores."""
    c_both = uuid.uuid4()
    c_vec_only = uuid.uuid4()
    c_fts_only = uuid.uuid4()
    doc_id = uuid.uuid4()

    vec_results = [
        RetrievedChunkRecord(
            chunk_id=c_vec_only,
            document_id=doc_id,
            document_title="Doc",
            project_id=None,
            chunk_index=0,
            content="Vector top 1",
            page_number=1,
            page_end=1,
            vector_similarity=0.92,
        ),
        RetrievedChunkRecord(
            chunk_id=c_both,
            document_id=doc_id,
            document_title="Doc",
            project_id=None,
            chunk_index=1,
            content="Both rank 2",
            page_number=2,
            page_end=2,
            vector_similarity=0.88,
        ),
    ]
    fts_results = [
        RetrievedChunkRecord(
            chunk_id=c_fts_only,
            document_id=doc_id,
            document_title="Doc",
            project_id=None,
            chunk_index=2,
            content="FTS top 1",
            page_number=3,
            page_end=3,
            fts_score=0.80,
        ),
        RetrievedChunkRecord(
            chunk_id=c_both,
            document_id=doc_id,
            document_title="Doc",
            project_id=None,
            chunk_index=1,
            content="Both rank 2",
            page_number=2,
            page_end=2,
            fts_score=0.75,
        ),
    ]

    fused = compute_rrf_scores(vec_results, fts_results, rrf_k=60, top_k=3)

    assert len(fused) == 3
    assert fused[0].chunk_id == c_both
    assert fused[0].retrieval_sources == ("vector", "fts")
    assert fused[0].rrf_score == pytest.approx(2.0 / 62.0)
    assert fused[0].vector_rank == 2
    assert fused[0].fts_rank == 2


@pytest.mark.asyncio
async def test_vector_fts_hybrid_retrieval_and_tenant_isolation(
    pg_session: AsyncSession,
) -> None:
    """Verify pgvector cosine, FTS GIN, hybrid RRF, status exclusion, and org/project isolation."""
    org_a = await _seed_org_corpus(pg_session, slug_prefix="tenant-a")
    org_b = await _seed_org_corpus(pg_session, slug_prefix="tenant-b")

    repo = RetrievalRepository(pg_session)
    service = RetrievalService(pg_session)

    # 1. Vector search orders closest indexed chunk first, skips pending docs and low similarity.
    query_vec = _unit_vec({0: 1.0})
    vec_hits = await repo.vector_search(
        organization_id=org_a["org_id"],
        query_embedding=query_vec,
        limit=10,
        min_similarity=0.5,
    )
    vec_ids = [h.chunk_id for h in vec_hits]
    assert vec_ids == [org_a["chunk_auth_jwt_id"], org_a["chunk_auth_argon_id"]]
    assert org_a["chunk_pending_id"] not in vec_ids
    assert org_b["chunk_auth_jwt_id"] not in vec_ids
    assert vec_hits[0].vector_similarity is not None
    assert vec_hits[0].vector_similarity > vec_hits[1].vector_similarity  # type: ignore[operator]

    # 2. FTS search uses stemmed OR tsquery cleanly and populates generated GIN search_vector.
    fts_hits = await repo.fts_search(
        organization_id=org_a["org_id"],
        query="How does devdesk_refresh_token authentication work?",
        limit=10,
    )
    fts_ids = [h.chunk_id for h in fts_hits]
    assert fts_ids[0] == org_a["chunk_auth_jwt_id"]
    assert org_a["chunk_pending_id"] not in fts_ids
    assert org_b["chunk_auth_jwt_id"] not in fts_ids
    assert all(h.fts_score is not None and h.fts_score > 0 for h in fts_hits)

    # Stopword/punctuation-only query must safely return [] without SQL tsquery syntax errors.
    assert (
        await repo.fts_search(
            organization_id=org_a["org_id"],
            query="the & is | (a) !!!",
            limit=10,
        )
        == []
    )

    # 3. Hybrid RRF boosts dual vector+FTS hits to the top over single-source hits.
    # Vector query strongly prefers c_billing (axis 3=0.72, axis 0=0.69), while
    # FTS matches Argon2id login text cleanly -> c_auth_argon hits both vector & FTS if tuned.
    balanced_vec = _unit_vec({0: 0.70, 2: 0.50, 3: 0.51})
    hybrid_hits = await service.retrieve_hybrid(
        org_id=org_a["org_id"],
        query_text="Argon2id login credential brute-force",
        query_embedding=balanced_vec,
        top_k=5,
        min_similarity=0.4,
    )
    assert hybrid_hits[0].chunk_id == org_a["chunk_auth_argon_id"]
    assert set(hybrid_hits[0].retrieval_sources) == {"vector", "fts"}

    # 4. Project filter restricts results to that project only and rejects cross-org project IDs.
    billing_only = await service.retrieve_hybrid(
        org_id=org_a["org_id"],
        query_text="JWT Argon2id Stripe webhook",
        query_embedding=_unit_vec({0: 0.6, 3: 0.8}),
        project_id=org_a["proj_billing_id"],
        top_k=5,
        min_similarity=0.2,
    )
    assert [c.chunk_id for c in billing_only] == [org_a["chunk_billing_id"]]

    with pytest.raises(HTTPException) as exc_info:
        await service.retrieve_hybrid(
            org_id=org_a["org_id"],
            query_text="JWT authentication",
            query_embedding=query_vec,
            project_id=org_b["proj_auth_id"],
        )
    assert exc_info.value.status_code == 404
