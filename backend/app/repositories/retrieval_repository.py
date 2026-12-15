import uuid
from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy import Text, cast, func, literal, select
from sqlalchemy.dialects.postgresql import TSQUERY
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.document import Document, DocumentChunk, DocumentStatus


@dataclass(frozen=True)
class RetrievedChunkRecord:
    """Raw chunk row returned by a single retrieval backend (vector or FTS)."""

    chunk_id: uuid.UUID
    document_id: uuid.UUID
    document_title: str
    project_id: uuid.UUID | None
    chunk_index: int
    content: str
    page_number: int | None
    page_end: int | None
    vector_similarity: float | None = None
    fts_score: float | None = None


class RetrievalRepository:
    """Organization-scoped pgvector and PostgreSQL FTS retrieval queries."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def vector_search(
        self,
        *,
        organization_id: uuid.UUID,
        query_embedding: Sequence[float],
        project_id: uuid.UUID | None = None,
        limit: int = 20,
        min_similarity: float | None = 0.25,
    ) -> list[RetrievedChunkRecord]:
        """Search indexed chunks by pgvector cosine similarity within an organization."""
        if limit <= 0:
            return []

        embedding_list = [float(v) for v in query_embedding]
        cosine_distance = DocumentChunk.embedding.cosine_distance(embedding_list)
        similarity_expr = (1.0 - cosine_distance).label("vector_similarity")

        stmt = (
            select(
                DocumentChunk.id.label("chunk_id"),
                DocumentChunk.document_id.label("document_id"),
                Document.title.label("document_title"),
                Document.project_id.label("project_id"),
                DocumentChunk.chunk_index.label("chunk_index"),
                DocumentChunk.content.label("content"),
                DocumentChunk.page_number.label("page_number"),
                DocumentChunk.page_end.label("page_end"),
                similarity_expr,
            )
            .join(Document, DocumentChunk.document_id == Document.id)
            .where(
                Document.organization_id == organization_id,
                DocumentChunk.organization_id == organization_id,
                Document.status == DocumentStatus.INDEXED.value,
                DocumentChunk.embedding.is_not(None),
            )
        )

        if project_id is not None:
            stmt = stmt.where(Document.project_id == project_id)
        if min_similarity is not None:
            stmt = stmt.where((1.0 - cosine_distance) >= min_similarity)

        stmt = stmt.order_by(cosine_distance.asc(), DocumentChunk.id.asc()).limit(limit)
        result = await self.db.execute(stmt)
        rows = result.all()

        return [
            RetrievedChunkRecord(
                chunk_id=row.chunk_id,
                document_id=row.document_id,
                document_title=row.document_title,
                project_id=row.project_id,
                chunk_index=row.chunk_index,
                content=row.content,
                page_number=row.page_number,
                page_end=row.page_end,
                vector_similarity=float(row.vector_similarity),
                fts_score=None,
            )
            for row in rows
        ]

    async def fts_search(
        self,
        *,
        organization_id: uuid.UUID,
        query: str,
        project_id: uuid.UUID | None = None,
        limit: int = 20,
    ) -> list[RetrievedChunkRecord]:
        """Search indexed chunks using stemmed PostgreSQL OR full-text search (GIN)."""
        normalized_query = query.strip()
        if not normalized_query or limit <= 0:
            return []

        # Convert plainto_tsquery's strict '&' into '|' so multi-word developer questions
        # still match relevant chunks when one non-essential keyword is phrased differently,
        # while ts_rank_cd scores chunks matching more query terms higher.
        plain_tsquery = func.plainto_tsquery("english", literal(normalized_query))
        or_tsquery_expr = cast(
            func.nullif(
                func.replace(cast(plain_tsquery, Text), "' & '", "' | '"),
                "",
            ),
            TSQUERY,
        )
        tsq_cte = select(or_tsquery_expr.label("tsq")).cte("fts_query")
        rank_expr = func.ts_rank_cd(
            DocumentChunk.search_vector, tsq_cte.c.tsq, 32
        ).label("fts_score")

        stmt = (
            select(
                DocumentChunk.id.label("chunk_id"),
                DocumentChunk.document_id.label("document_id"),
                Document.title.label("document_title"),
                Document.project_id.label("project_id"),
                DocumentChunk.chunk_index.label("chunk_index"),
                DocumentChunk.content.label("content"),
                DocumentChunk.page_number.label("page_number"),
                DocumentChunk.page_end.label("page_end"),
                rank_expr,
            )
            .join(Document, DocumentChunk.document_id == Document.id)
            .select_from(DocumentChunk)
            .join(tsq_cte, literal(True))
            .where(
                tsq_cte.c.tsq.is_not(None),
                Document.organization_id == organization_id,
                DocumentChunk.organization_id == organization_id,
                Document.status == DocumentStatus.INDEXED.value,
                DocumentChunk.search_vector.op("@@")(tsq_cte.c.tsq),
            )
        )

        if project_id is not None:
            stmt = stmt.where(Document.project_id == project_id)

        stmt = stmt.order_by(rank_expr.desc(), DocumentChunk.id.asc()).limit(limit)
        result = await self.db.execute(stmt)
        rows = result.all()

        return [
            RetrievedChunkRecord(
                chunk_id=row.chunk_id,
                document_id=row.document_id,
                document_title=row.document_title,
                project_id=row.project_id,
                chunk_index=row.chunk_index,
                content=row.content,
                page_number=row.page_number,
                page_end=row.page_end,
                vector_similarity=None,
                fts_score=float(row.fts_score),
            )
            for row in rows
        ]
