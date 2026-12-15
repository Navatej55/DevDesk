from dataclasses import dataclass

from app.services.document_extraction_service import ExtractedDocument


@dataclass(frozen=True)
class TextChunk:
    """Deterministic character-bounded chunk ready for embedding and citation."""

    chunk_index: int
    content: str
    char_count: int
    page_number: int | None
    page_end: int | None
    source_start_char: int
    source_end_char: int


@dataclass(frozen=True)
class _PageSpan:
    page_number: int | None
    start: int
    end: int


class ChunkingService:
    """Deterministic character-based document chunker preserving page metadata.

    Note: Boundaries and overlap are measured in characters rather than LLM tokens,
    because no tokenizer library is included in backend dependencies.
    """

    def __init__(self, *, chunk_size: int = 1200, chunk_overlap: int = 200) -> None:
        if chunk_size < 100:
            raise ValueError("chunk_size must be at least 100 characters.")
        if chunk_overlap < 0 or chunk_overlap >= chunk_size:
            raise ValueError("chunk_overlap must be >= 0 and strictly less than chunk_size.")
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap

    def _find_split_end(self, text: str, start: int) -> int:
        """Choose a deterministic split boundary near start + chunk_size."""
        hard_end = min(len(text), start + self.chunk_size)
        if hard_end >= len(text):
            return len(text)

        min_break = start + max(1, self.chunk_size // 2)
        window = text[start:hard_end]

        for sep in ("\n\n", "\n", ". ", "? ", "! ", " "):
            rel_idx = window.rfind(sep)
            if rel_idx != -1:
                candidate = start + rel_idx + (len(sep) if sep.strip() else 0)
                if candidate >= min_break and candidate > start:
                    return candidate

        return hard_end

    def _next_start(self, *, text: str, start: int, end: int, text_len: int) -> int:
        """Advance strictly forward while applying bounded overlap on word boundaries."""
        if end >= text_len:
            return text_len

        raw_next = end - self.chunk_overlap
        if raw_next <= start:
            return end

        # Snap forward past a split word so overlapping chunks start cleanly on words.
        if raw_next > 0 and not text[raw_next - 1].isspace():
            while raw_next < end and not text[raw_next].isspace():
                raw_next += 1
        return raw_next

    def _trim_span(self, text: str, start: int, end: int) -> tuple[int, int] | None:
        """Trim leading and trailing whitespace while keeping exact character offsets."""
        while start < end and text[start].isspace():
            start += 1
        while end > start and text[end - 1].isspace():
            end -= 1
        if start >= end:
            return None
        return start, end

    def _chunk_with_spans(
        self,
        text: str,
        page_spans: list[_PageSpan],
    ) -> list[TextChunk]:
        normalized = text.strip()
        if not normalized:
            return []

        chunks: list[TextChunk] = []
        cursor = 0
        text_len = len(text)

        while cursor < text_len:
            while cursor < text_len and text[cursor].isspace():
                cursor += 1
            if cursor >= text_len:
                break

            raw_end = self._find_split_end(text, cursor)
            trimmed = self._trim_span(text, cursor, raw_end)
            if trimmed is not None:
                c_start, c_end = trimmed
                content = text[c_start:c_end]

                # Skip exact duplicate content if an edge boundary collapsed onto prior chunk
                if not chunks or content != chunks[-1].content:
                    overlapping_pages = [
                        span.page_number
                        for span in page_spans
                        if span.page_number is not None
                        and span.end > c_start
                        and span.start < c_end
                    ]
                    page_start = overlapping_pages[0] if overlapping_pages else None
                    page_end = overlapping_pages[-1] if overlapping_pages else None
                    chunks.append(
                        TextChunk(
                            chunk_index=len(chunks),
                            content=content,
                            char_count=len(content),
                            page_number=page_start,
                            page_end=page_end,
                            source_start_char=c_start,
                            source_end_char=c_end,
                        )
                    )

            if raw_end >= text_len:
                break

            cursor = self._next_start(
                text=text,
                start=cursor,
                end=raw_end,
                text_len=text_len,
            )

        return chunks

    def chunk_text(
        self,
        text: str,
        *,
        page_number: int | None = None,
    ) -> list[TextChunk]:
        """Chunk a plain string deterministically with optional fixed page metadata."""
        if not isinstance(text, str) or not text.strip():
            return []
        spans = (
            [_PageSpan(page_number=page_number, start=0, end=len(text))]
            if page_number is not None
            else []
        )
        return self._chunk_with_spans(text, spans)

    def chunk_document(self, extracted: ExtractedDocument) -> list[TextChunk]:
        """Chunk an ExtractedDocument while preserving accurate page ranges."""
        if not extracted.pages:
            return self.chunk_text(extracted.text)

        parts: list[str] = []
        page_spans: list[_PageSpan] = []
        offset = 0

        for idx, page in enumerate(extracted.pages):
            page_text = page.text.strip()
            if not page_text:
                continue
            if parts:
                parts.append("\n\n")
                offset += 2
            start = offset
            parts.append(page_text)
            offset += len(page_text)
            page_spans.append(
                _PageSpan(page_number=page.page_number, start=start, end=offset)
            )

        if not parts:
            return []

        return self._chunk_with_spans("".join(parts), page_spans)
