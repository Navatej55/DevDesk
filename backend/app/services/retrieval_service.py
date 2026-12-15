import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.repositories.project_repository import ProjectRepository
from app.repositories.retrieval_repository import (
    RetrievalRepository,
    RetrievedChunkRecord,
)

RetrievalSource = Literal["vector", "fts"]


@dataclass(frozen=True)
class FusedChunk:
    """Merged retrieval candidate produced by vector, FTS, or Reciprocal Rank Fusion."""

    chunk_id: uuid.UUID
    document_id: uuid.UUID
    document_title: str
    project_id: uuid.UUID | None
    chunk_index: int
    content: str
    page_number: int | None
    page_end: int | None
    rrf_score: float
    vector_similarity: float | None
    fts_score: float | None
    vector_rank: int | None
    fts_rank: int | None
    retrieval_sources: tuple[RetrievalSource, ...]


def compute_rrf_scores(
    vector_results: Sequence[RetrievedChunkRecord],
    fts_results: Sequence[RetrievedChunkRecord],
    *,
    rrf_k: int = 60,
    top_k: int = 6,
) -> list[FusedChunk]:
    """Fuse dense vector and lexical FTS rankings using Reciprocal Rank Fusion (RRF)."""
    if top_k <= 0:
        return []
    if rrf_k <= 0:
        raise ValueError("rrf_k must be positive.")

    accumulated: dict[uuid.UUID, dict[str, object]] = {}

    for rank, rec in enumerate(vector_results, start=1):
        entry = accumulated.get(rec.chunk_id)
        if entry is None:
            entry = {
                "record": rec,
                "rrf_score": 0.0,
                "vector_similarity": rec.vector_similarity,
                "fts_score": None,
                "vector_rank": rank,
                "fts_rank": None,
                "sources": ["vector"],
            }
            accumulated[rec.chunk_id] = entry
        else:
            entry["vector_similarity"] = rec.vector_similarity
            entry["vector_rank"] = rank
            sources = entry["sources"]
            assert isinstance(sources, list)
            if "vector" not in sources:
                sources.append("vector")
        entry["rrf_score"] = float(entry["rrf_score"]) + (1.0 / (rrf_k + rank))

    for rank, rec in enumerate(fts_results, start=1):
        entry = accumulated.get(rec.chunk_id)
        if entry is None:
            entry = {
                "record": rec,
                "rrf_score": 0.0,
                "vector_similarity": None,
                "fts_score": rec.fts_score,
                "vector_rank": None,
                "fts_rank": rank,
                "sources": ["fts"],
            }
            accumulated[rec.chunk_id] = entry
        else:
            entry["fts_score"] = rec.fts_score
            entry["fts_rank"] = rank
            sources = entry["sources"]
            assert isinstance(sources, list)
            if "fts" not in sources:
                sources.append("fts")
        entry["rrf_score"] = float(entry["rrf_score"]) + (1.0 / (rrf_k + rank))

    fused: list[FusedChunk] = []
    for entry in accumulated.values():
        rec = entry["record"]
        assert isinstance(rec, RetrievedChunkRecord)
        sources = entry["sources"]
        assert isinstance(sources, list)
        fused.append(
            FusedChunk(
                chunk_id=rec.chunk_id,
                document_id=rec.document_id,
                document_title=rec.document_title,
                project_id=rec.project_id,
                chunk_index=rec.chunk_index,
                content=rec.content,
                page_number=rec.page_number,
                page_end=rec.page_end,
                rrf_score=float(entry["rrf_score"]),
                vector_similarity=entry["vector_similarity"],  # type: ignore[arg-type]
                fts_score=entry["fts_score"],  # type: ignore[arg-type]
                vector_rank=entry["vector_rank"],  # type: ignore[arg-type]
                fts_rank=entry["fts_rank"],  # type: ignore[arg-type]
                retrieval_sources=tuple(sources),
            )
        )

    fused.sort(
        key=lambda item: (
            -item.rrf_score,
            -(item.vector_similarity if item.vector_similarity is not None else -1.0),
            -(item.fts_score if item.fts_score is not None else -1.0),
            str(item.chunk_id),
        )
    )
    return fused[:top_k]


class RetrievalService:
    """High-level retrieval service coordinating tenant checks, vector, FTS, and RRF."""

    def __init__(
        self,
        db: AsyncSession,
        *,
        settings: Settings | None = None,
    ) -> None:
        self.db = db
        self.settings = settings or get_settings()
        self.repo = RetrievalRepository(db)
        self.project_repo = ProjectRepository(db)

    async def _validate_project_scope(
        self, org_id: uuid.UUID, project_id: uuid.UUID | None
    ) -> None:
        if project_id is None:
            return
        project = await self.project_repo.get_by_id(project_id, org_id)
        if project is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Project not found.",
            )

    async def retrieve_vector_only(
        self,
        *,
        org_id: uuid.UUID,
        query_embedding: Sequence[float],
        project_id: uuid.UUID | None = None,
        top_k: int | None = None,
        min_similarity: float | None = None,
    ) -> list[FusedChunk]:
        """Run dense vector similarity retrieval scoped to an organization (and optional project)."""
        await self._validate_project_scope(org_id, project_id)
        k = top_k if top_k is not None else self.settings.RAG_TOP_K
        threshold = (
            min_similarity
            if min_similarity is not None
            else self.settings.RAG_MIN_VECTOR_SIMILARITY
        )
        results = await self.repo.vector_search(
            organization_id=org_id,
            query_embedding=query_embedding,
            project_id=project_id,
            limit=k,
            min_similarity=threshold,
        )
        return compute_rrf_scores(
            results,
            [],
            rrf_k=self.settings.RAG_RRF_K,
            top_k=k,
        )

    async def retrieve_fts_only(
        self,
        *,
        org_id: uuid.UUID,
        query_text: str,
        project_id: uuid.UUID | None = None,
        top_k: int | None = None,
    ) -> list[FusedChunk]:
        """Run PostgreSQL full-text search retrieval scoped to an organization (and optional project)."""
        await self._validate_project_scope(org_id, project_id)
        k = top_k if top_k is not None else self.settings.RAG_TOP_K
        results = await self.repo.fts_search(
            organization_id=org_id,
            query=query_text,
            project_id=project_id,
            limit=k,
        )
        return compute_rrf_scores(
            [],
            results,
            rrf_k=self.settings.RAG_RRF_K,
            top_k=k,
        )

    async def retrieve_hybrid(
        self,
        *,
        org_id: uuid.UUID,
        query_text: str,
        query_embedding: Sequence[float],
        project_id: uuid.UUID | None = None,
        top_k: int | None = None,
        vector_candidates: int | None = None,
        fts_candidates: int | None = None,
        min_similarity: float | None = None,
        rrf_k: int | None = None,
    ) -> list[FusedChunk]:
        """Execute vector + FTS searches sequentially and merge via Reciprocal Rank Fusion."""
        await self._validate_project_scope(org_id, project_id)

        k = top_k if top_k is not None else self.settings.RAG_TOP_K
        vec_limit = (
            vector_candidates
            if vector_candidates is not None
            else self.settings.RAG_VECTOR_CANDIDATES
        )
        fts_limit = (
            fts_candidates
            if fts_candidates is not None
            else self.settings.RAG_FTS_CANDIDATES
        )
        threshold = (
            min_similarity
            if min_similarity is not None
            else self.settings.RAG_MIN_VECTOR_SIMILARITY
        )
        fusion_k = rrf_k if rrf_k is not None else self.settings.RAG_RRF_K

        # Run sequentially: AsyncSession forbids concurrent queries on one session.
        vector_results = await self.repo.vector_search(
            organization_id=org_id,
            query_embedding=query_embedding,
            project_id=project_id,
            limit=max(vec_limit, k),
            min_similarity=threshold,
        )
        fts_results = await self.repo.fts_search(
            organization_id=org_id,
            query=query_text,
            project_id=project_id,
            limit=max(fts_limit, k),
        )
        return compute_rrf_scores(
            vector_results,
            fts_results,
            rrf_k=fusion_k,
            top_k=k,
        )
