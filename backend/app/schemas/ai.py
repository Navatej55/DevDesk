import uuid
from typing import Literal

from pydantic import BaseModel, Field, field_validator

RetrievalSourceType = Literal["vector", "fts"]


class AskQuestionRequest(BaseModel):
    """Organization-scoped developer question sent to the DevDesk RAG assistant."""

    question: str = Field(..., min_length=3, max_length=2000)
    project_id: uuid.UUID | None = None
    top_k: int | None = Field(default=None, ge=1, le=12)

    @field_validator("question")
    @classmethod
    def validate_question(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Question must contain at least 3 non-whitespace characters.")
        return cleaned


class CitationItem(BaseModel):
    """Verified citation pointing back to an indexed document chunk."""

    document_id: uuid.UUID
    document_title: str
    chunk_id: uuid.UUID
    chunk_index: int
    page_number: int | None = None
    page_end: int | None = None
    excerpt: str
    score: float
    vector_similarity: float | None = None
    fts_score: float | None = None
    retrieval_sources: list[RetrievalSourceType]


class AskQuestionResponse(BaseModel):
    """Grounded RAG answer returned by POST /api/v1/orgs/{org_id}/ai/ask."""

    answer: str
    grounded: bool
    insufficient_evidence: bool
    citations: list[CitationItem]
    model: str
    provider: str
    retrieved_chunk_count: int
