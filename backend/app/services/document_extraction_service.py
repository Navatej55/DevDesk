import asyncio
import io
from dataclasses import dataclass
from pathlib import Path

from pypdf import PdfReader
from pypdf.errors import PdfReadError

from app.core.config import get_settings

SUPPORTED_EXTENSIONS: dict[str, str] = {
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".md": "text/markdown",
}

_ALLOWED_MIME_ALIASES: dict[str, set[str]] = {
    ".pdf": {"application/pdf", "application/octet-stream"},
    ".txt": {"text/plain", "application/octet-stream"},
    ".md": {
        "text/markdown",
        "text/x-markdown",
        "text/plain",
        "application/octet-stream",
    },
}

_BINARY_MAGIC_PREFIXES: tuple[bytes, ...] = (
    b"%PDF-",
    b"MZ",
    b"\x89PNG\r\n\x1a\n",
    b"\xff\xd8\xff",
    b"PK\x03\x04",
    b"\x7fELF",
    b"GIF87a",
    b"GIF89a",
)


class DocumentExtractionError(ValueError):
    """Domain error raised when document validation or text extraction fails."""

    def __init__(self, message: str, *, code: str) -> None:
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class ExtractedPage:
    """Extracted normalized text for a single logical page (1-based for PDFs)."""

    page_number: int | None
    text: str


@dataclass(frozen=True)
class ExtractedDocument:
    """Structured extraction result containing normalized text and page metadata."""

    filename: str
    extension: str
    mime_type: str
    text: str
    pages: list[ExtractedPage]
    page_count: int
    total_chars: int


def _normalize_text(raw: str) -> str:
    """Strip PostgreSQL-incompatible NUL bytes and normalize newlines."""
    return raw.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n").strip()


class DocumentExtractionService:
    """Extract normalized plain text from PDF, TXT, and Markdown documents."""

    def __init__(self, *, max_size_bytes: int | None = None) -> None:
        self.max_size_bytes = (
            max_size_bytes
            if max_size_bytes is not None
            else get_settings().max_document_size_bytes
        )

    def _validate_inputs(
        self,
        *,
        filename: str,
        content: bytes,
        declared_mime_type: str | None,
    ) -> tuple[str, str]:
        clean_name = Path(filename.strip()).name
        if not clean_name:
            raise DocumentExtractionError(
                "Filename cannot be empty.",
                code="invalid_filename",
            )

        ext = Path(clean_name).suffix.lower()
        if ext not in SUPPORTED_EXTENSIONS:
            supported = ", ".join(sorted(SUPPORTED_EXTENSIONS))
            raise DocumentExtractionError(
                f"Unsupported file type '{ext or '(none)'}'. Supported extensions: {supported}.",
                code="unsupported_format",
            )

        if not content:
            raise DocumentExtractionError(
                "Uploaded document is empty.",
                code="empty_document",
            )

        if len(content) > self.max_size_bytes:
            raise DocumentExtractionError(
                f"Document exceeds maximum allowed size of {self.max_size_bytes} bytes.",
                code="file_too_large",
            )

        canonical_mime = SUPPORTED_EXTENSIONS[ext]
        if declared_mime_type:
            cleaned_mime = declared_mime_type.split(";")[0].strip().lower()
            if cleaned_mime and cleaned_mime not in _ALLOWED_MIME_ALIASES[ext]:
                raise DocumentExtractionError(
                    f"MIME type '{cleaned_mime}' does not match expected type for '{ext}' files.",
                    code="unsupported_mime_type",
                )

        return clean_name, ext

    @staticmethod
    def validate_signature(ext: str, content: bytes) -> None:
        """Verify actual file signature/bytes match the declared supported extension."""
        head = content[:1024]
        if ext == ".pdf":
            trimmed = head.lstrip(b"\xef\xbb\xbf \t\r\n")
            if not trimmed.startswith(b"%PDF-"):
                raise DocumentExtractionError(
                    "File content does not match a valid PDF signature (%PDF-).",
                    code="invalid_file_signature",
                )
            return

        if b"\x00" in content:
            raise DocumentExtractionError(
                "Text/Markdown file contains binary NUL bytes and cannot be ingested as plain text.",
                code="invalid_file_signature",
            )
        for magic in _BINARY_MAGIC_PREFIXES:
            if content.startswith(magic):
                raise DocumentExtractionError(
                    f"Binary file signature detected inside '{ext}' upload.",
                    code="invalid_file_signature",
                )

    def validate_upload_content(
        self,
        *,
        filename: str,
        content: bytes,
        declared_mime_type: str | None = None,
    ) -> tuple[str, str, str]:
        """Validate filename, extension, size, MIME type, signature, and readability pre-upload."""
        clean_name, ext = self._validate_inputs(
            filename=filename,
            content=content,
            declared_mime_type=declared_mime_type,
        )
        self.validate_signature(ext, content)
        if ext != ".pdf":
            # Ensure UTF-8 text is actually readable and non-empty before storing in S3
            self._extract_plain_text(content)
        return clean_name, ext, SUPPORTED_EXTENSIONS[ext]

    @staticmethod
    def _extract_pdf_pages(content: bytes) -> tuple[list[ExtractedPage], int]:
        try:
            reader = PdfReader(io.BytesIO(content), strict=False)
        except (PdfReadError, ValueError, EOFError, IndexError, OSError) as exc:
            raise DocumentExtractionError(
                "Uploaded PDF is malformed or unreadable.",
                code="malformed_pdf",
            ) from exc

        if reader.is_encrypted:
            raise DocumentExtractionError(
                "Encrypted or password-protected PDFs are not supported. Please remove encryption and re-upload.",
                code="encrypted_pdf",
            )

        try:
            total_pages = len(reader.pages)
            pages: list[ExtractedPage] = []
            for idx, page in enumerate(reader.pages, start=1):
                raw_page_text = page.extract_text() or ""
                normalized_page = _normalize_text(raw_page_text)
                if normalized_page:
                    pages.append(ExtractedPage(page_number=idx, text=normalized_page))
        except (PdfReadError, ValueError, EOFError, IndexError, KeyError, TypeError) as exc:
            raise DocumentExtractionError(
                "Failed while reading pages from malformed PDF.",
                code="malformed_pdf",
            ) from exc

        if not pages:
            raise DocumentExtractionError(
                "PDF contains no extractable text. Scanned image-only PDFs require OCR, which is not implemented.",
                code="no_extractable_text",
            )

        return pages, total_pages

    @staticmethod
    def _extract_plain_text(content: bytes) -> list[ExtractedPage]:
        try:
            decoded = content.decode("utf-8-sig")
        except UnicodeDecodeError:
            try:
                decoded = content.decode("utf-8")
            except UnicodeDecodeError as exc:
                raise DocumentExtractionError(
                    "Text/Markdown document must be valid UTF-8 encoded text.",
                    code="invalid_encoding",
                ) from exc

        normalized = _normalize_text(decoded)
        if not normalized:
            raise DocumentExtractionError(
                "Document contains no readable text content.",
                code="empty_document",
            )
        return [ExtractedPage(page_number=None, text=normalized)]

    def extract_sync(
        self,
        *,
        filename: str,
        content: bytes,
        declared_mime_type: str | None = None,
    ) -> ExtractedDocument:
        """Synchronously validate and extract normalized text from a document."""
        clean_name, ext = self._validate_inputs(
            filename=filename,
            content=content,
            declared_mime_type=declared_mime_type,
        )
        self.validate_signature(ext, content)

        if ext == ".pdf":
            pages, page_count = self._extract_pdf_pages(content)
        else:
            pages = self._extract_plain_text(content)
            page_count = 1

        combined_text = "\n\n".join(page.text for page in pages)
        return ExtractedDocument(
            filename=clean_name,
            extension=ext,
            mime_type=SUPPORTED_EXTENSIONS[ext],
            text=combined_text,
            pages=pages,
            page_count=page_count,
            total_chars=len(combined_text),
        )

    async def extract(
        self,
        *,
        filename: str,
        content: bytes,
        declared_mime_type: str | None = None,
    ) -> ExtractedDocument:
        """Asynchronously extract document text without blocking the event loop."""
        return await asyncio.to_thread(
            self.extract_sync,
            filename=filename,
            content=content,
            declared_mime_type=declared_mime_type,
        )
