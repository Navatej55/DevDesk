import io

import pypdf
import pytest

from app.services.document_extraction_service import (
    DocumentExtractionError,
    DocumentExtractionService,
)


def _build_minimal_pdf(pages_text: list[str]) -> bytes:
    """Construct a valid minimal multi-page PDF with Helvetica text streams."""
    objects: list[bytes] = []
    # 1: Catalog, 2: Pages, 3: Font, then per page (Page obj + Content stream)
    num_pages = len(pages_text)
    page_obj_ids = [4 + (i * 2) for i in range(num_pages)]

    objects.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    kids = " ".join(f"{pid} 0 R" for pid in page_obj_ids).encode("ascii")
    objects.append(b"<< /Type /Pages /Kids [" + kids + b"] /Count " + str(num_pages).encode("ascii") + b" >>")
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")

    for i, text in enumerate(pages_text):
        page_id = 4 + (i * 2)
        content_id = page_id + 1
        escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        stream_data = f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET".encode("latin-1")
        page_dict = (
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content_id} 0 R >>"
        ).encode("ascii")
        content_obj = (
            f"<< /Length {len(stream_data)} >>\nstream\n".encode("ascii")
            + stream_data
            + b"\nendstream"
        )
        objects.append(page_dict)
        objects.append(content_obj)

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


@pytest.mark.asyncio
async def test_extract_valid_multipage_pdf_preserves_pages() -> None:
    """Valid multi-page PDF preserves page numbers and extracted text asynchronously."""
    pdf_bytes = _build_minimal_pdf(
        [
            "Authentication uses JWT access tokens.",
            "Refresh rotation persists hashed tokens in PostgreSQL.",
        ]
    )
    service = DocumentExtractionService()
    extracted = await service.extract(
        filename="auth-architecture.pdf",
        content=pdf_bytes,
        declared_mime_type="application/pdf",
    )

    assert extracted.extension == ".pdf"
    assert extracted.mime_type == "application/pdf"
    assert extracted.page_count == 2
    assert len(extracted.pages) == 2
    assert extracted.pages[0].page_number == 1
    assert "JWT access tokens" in extracted.pages[0].text
    assert extracted.pages[1].page_number == 2
    assert "PostgreSQL" in extracted.pages[1].text


def test_extract_txt_and_markdown() -> None:
    """Plain text and Markdown files normalize CRLF and reject empty/invalid content."""
    service = DocumentExtractionService()

    txt_doc = service.extract_sync(
        filename="notes.txt",
        content=b"Line one\r\nLine two\r\n",
        declared_mime_type="text/plain",
    )
    assert txt_doc.extension == ".txt"
    assert txt_doc.page_count == 1
    assert txt_doc.text == "Line one\nLine two"
    assert txt_doc.pages[0].page_number is None

    md_doc = service.extract_sync(
        filename="architecture.MD",
        content=b"# Auth Flow\n\nUses Redis JTI revocation.",
        declared_mime_type="application/octet-stream",
    )
    assert md_doc.extension == ".md"
    assert md_doc.mime_type == "text/markdown"
    assert "Redis JTI revocation" in md_doc.text


def test_extraction_error_cases() -> None:
    """Empty, unsupported, malformed, encrypted, oversized, and OCR-less PDFs fail clearly."""
    service = DocumentExtractionService(max_size_bytes=2048)

    with pytest.raises(DocumentExtractionError) as empty_exc:
        service.extract_sync(filename="empty.txt", content=b"")
    assert empty_exc.value.code == "empty_document"

    with pytest.raises(DocumentExtractionError) as ws_exc:
        service.extract_sync(filename="blank.md", content=b"   \n\t  ")
    assert ws_exc.value.code == "empty_document"

    with pytest.raises(DocumentExtractionError) as ext_exc:
        service.extract_sync(filename="payload.exe", content=b"MZ...")
    assert ext_exc.value.code == "unsupported_format"

    with pytest.raises(DocumentExtractionError) as mime_exc:
        service.extract_sync(
            filename="fake.pdf",
            content=b"%PDF-1.4...",
            declared_mime_type="image/png",
        )
    assert mime_exc.value.code == "unsupported_mime_type"

    with pytest.raises(DocumentExtractionError) as size_exc:
        service.extract_sync(filename="big.txt", content=b"a" * 3000)
    assert size_exc.value.code == "file_too_large"

    with pytest.raises(DocumentExtractionError) as nul_exc:
        service.extract_sync(filename="binary.txt", content=b"Line\x00binary")
    assert nul_exc.value.code == "invalid_file_signature"

    with pytest.raises(DocumentExtractionError) as bad_pdf_exc:
        service.extract_sync(filename="corrupt.pdf", content=b"%PDF-1.4 corrupt-garbage")
    assert bad_pdf_exc.value.code == "malformed_pdf"

    # Encrypted PDF
    enc_writer = pypdf.PdfWriter()
    enc_writer.add_blank_page(200, 200)
    enc_writer.encrypt("secret", algorithm="RC4-128")
    enc_buf = io.BytesIO()
    enc_writer.write(enc_buf)
    with pytest.raises(DocumentExtractionError) as enc_exc:
        service.extract_sync(filename="locked.pdf", content=enc_buf.getvalue())
    assert enc_exc.value.code == "encrypted_pdf"

    # Scanned/blank PDF with no extractable text
    blank_writer = pypdf.PdfWriter()
    blank_writer.add_blank_page(200, 200)
    blank_buf = io.BytesIO()
    blank_writer.write(blank_buf)
    with pytest.raises(DocumentExtractionError) as ocr_exc:
        service.extract_sync(filename="scan.pdf", content=blank_buf.getvalue())
    assert ocr_exc.value.code == "no_extractable_text"
    assert "OCR" in str(ocr_exc.value)
