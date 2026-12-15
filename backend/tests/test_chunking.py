import pytest

from app.services.chunking_service import ChunkingService
from app.services.document_extraction_service import (
    ExtractedDocument,
    ExtractedPage,
)


def test_chunking_empty_and_invalid_configuration() -> None:
    """Empty inputs return [] and invalid chunk parameters raise ValueError."""
    chunker = ChunkingService(chunk_size=300, chunk_overlap=50)
    assert chunker.chunk_text("") == []
    assert chunker.chunk_text("   \n\t  ") == []

    with pytest.raises(ValueError, match="chunk_size"):
        ChunkingService(chunk_size=50, chunk_overlap=10)

    with pytest.raises(ValueError, match="chunk_overlap"):
        ChunkingService(chunk_size=200, chunk_overlap=200)


def test_chunking_small_document_single_chunk_without_duplicates() -> None:
    """Small text emits a single deterministic chunk without duplicate tail slices."""
    chunker = ChunkingService(chunk_size=500, chunk_overlap=100)
    text = "DevDesk authenticates requests with bearer JWT access tokens and Redis revocation."
    chunks = chunker.chunk_text(text, page_number=1)

    assert len(chunks) == 1
    assert chunks[0].chunk_index == 0
    assert chunks[0].content == text
    assert chunks[0].char_count == len(text)
    assert chunks[0].page_number == 1
    assert chunks[0].page_end == 1


def test_chunking_large_document_overlapping_and_deterministic() -> None:
    """Large text produces overlapping bounded chunks and identical output on repeated runs."""
    chunker = ChunkingService(chunk_size=220, chunk_overlap=50)
    paragraphs = [
        f"Paragraph {i}: DevDesk stores project issues sequentially with PostgreSQL row locks and Redis caching."
        for i in range(1, 10)
    ]
    text = "\n\n".join(paragraphs)

    run_a = chunker.chunk_text(text)
    run_b = chunker.chunk_text(text)

    assert run_a == run_b
    assert len(run_a) >= 3
    for idx, chunk in enumerate(run_a):
        assert chunk.chunk_index == idx
        assert chunk.content
        assert chunk.char_count <= 220

    # Verify non-trivial overlap exists between consecutive chunks
    overlap_found = False
    for prev, curr in zip(run_a, run_a[1:]):
        tail_words = prev.content.split()[-3:]
        if any(word in curr.content for word in tail_words):
            overlap_found = True
            break
    assert overlap_found is True

    # No duplicate adjacent chunks
    for prev, curr in zip(run_a, run_a[1:]):
        assert prev.content != curr.content


def test_chunk_document_preserves_multipage_metadata() -> None:
    """Chunks track starting and ending page numbers across ExtractedDocument pages."""
    page_1 = "Page one describes workspace authentication and Argon2 password hashing. " * 3
    page_2 = "Page two describes S3 document storage and pgvector cosine embeddings. " * 3
    page_3 = "Page three describes Celery background indexing and retrieval citations. " * 3
    full_text = f"{page_1.strip()}\n\n{page_2.strip()}\n\n{page_3.strip()}"

    doc = ExtractedDocument(
        filename="guide.pdf",
        extension=".pdf",
        mime_type="application/pdf",
        text=full_text,
        pages=[
            ExtractedPage(page_number=1, text=page_1.strip()),
            ExtractedPage(page_number=2, text=page_2.strip()),
            ExtractedPage(page_number=3, text=page_3.strip()),
        ],
        page_count=3,
        total_chars=len(full_text),
    )

    chunker = ChunkingService(chunk_size=240, chunk_overlap=40)
    chunks = chunker.chunk_document(doc)

    assert len(chunks) >= 3
    assert chunks[0].page_number == 1
    assert any(c.page_number == 2 or c.page_end == 2 for c in chunks)
    assert chunks[-1].page_end == 3
