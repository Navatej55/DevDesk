from collections.abc import AsyncGenerator
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from app.api.v1.endpoints.documents import (
    get_document_task_dispatcher,
    get_storage_service,
)
from app.core.config import get_settings
from app.core.redis import close_redis
from app.db.session import get_db
from app.main import app
from app.models.document import Document, DocumentStatus, StorageCleanupRecord
from app.services.storage_service import StorageError, StoredObjectInfo


class _FakeStorageService:
    """In-memory mock replacement for StorageService during API tests."""

    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, str]] = {}
        self.fail_upload = False
        self.fail_delete = False
        self.deleted_keys: list[str] = []

    async def upload_bytes(
        self,
        key: str,
        data: bytes,
        *,
        content_type: str = "application/octet-stream",
        metadata: dict[str, str] | None = None,
    ) -> StoredObjectInfo:
        if self.fail_upload:
            raise StorageError("Simulated S3 upload error", code="500")
        self.objects[key] = (data, content_type)
        return StoredObjectInfo(
            bucket="test-bucket",
            key=key,
            size_bytes=len(data),
            content_type=content_type,
        )

    async def generate_presigned_download_url(
        self,
        key: str,
        *,
        expires_in: int | None = None,
        filename: str | None = None,
    ) -> str:
        return f"https://test-bucket.s3.ap-south-1.amazonaws.com/{key}?X-Amz-Signature=mock&expires={expires_in}"

    async def delete_object(self, key: str) -> None:
        self.deleted_keys.append(key)
        if self.fail_delete:
            raise StorageError("Simulated S3 delete failure", code="500")
        self.objects.pop(key, None)


class _FakeDispatcher:
    def __init__(self) -> None:
        self.dispatched: list[tuple[str, int]] = []
        self.fail_dispatch = False

    def __call__(self, document_id: str, expected_version: int) -> None:
        if self.fail_dispatch:
            raise RuntimeError("Simulated Redis broker down")
        self.dispatched.append((document_id, expected_version))


@pytest_asyncio.fixture
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    """Provide an isolated database session that rolls back after each test."""
    settings = get_settings()
    test_engine = create_async_engine(settings.DATABASE_URL, poolclass=NullPool)
    async with test_engine.connect() as conn:
        transaction = await conn.begin()
        session = AsyncSession(
            bind=conn,
            expire_on_commit=False,
            join_transaction_mode="create_savepoint",
        )
        try:
            yield session
        finally:
            await session.close()
            await transaction.rollback()
    await test_engine.dispose()


@pytest_asyncio.fixture
async def doc_client(
    db_session: AsyncSession,
) -> AsyncGenerator[tuple[AsyncClient, _FakeStorageService, _FakeDispatcher, AsyncSession], None]:
    fake_storage = _FakeStorageService()
    fake_dispatcher = _FakeDispatcher()

    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[get_storage_service] = lambda: fake_storage
    app.dependency_overrides[get_document_task_dispatcher] = lambda: fake_dispatcher

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client, fake_storage, fake_dispatcher, db_session

    await close_redis()
    app.dependency_overrides.clear()


async def _register_user(
    client: AsyncClient, prefix: str, org_name: str
) -> tuple[str, str, str, str]:
    email = f"{prefix}-{uuid.uuid4().hex[:8]}@example.com"
    resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword123!",
            "full_name": f"{prefix} User",
            "organization_name": org_name,
        },
    )
    assert resp.status_code == 201
    data = resp.json()
    return (
        data["access_token"],
        data["user"]["id"],
        data["user"]["organizations"][0]["id"],
        email,
    )


async def _add_member(
    client: AsyncClient,
    owner_token: str,
    org_id: str,
    email: str,
    role: str = "member",
) -> None:
    add_resp = await client.post(
        f"/api/v1/orgs/{org_id}/members",
        headers={"Authorization": f"Bearer {owner_token}"},
        json={"email": email, "role": role},
    )
    assert add_resp.status_code == 201


@pytest.mark.asyncio
async def test_document_upload_validation_permissions_and_lifecycle(
    doc_client: tuple[AsyncClient, _FakeStorageService, _FakeDispatcher, AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify PDF/TXT/MD upload, signature/size checks, listing, download URL, reindex, delete, and RBAC."""
    client, fake_storage, fake_dispatcher, db_session = doc_client

    owner_token, _, org_a_id, _ = await _register_user(client, "doc-owner", "Doc Org Alpha")
    member_a_token, _, _, member_a_email = await _register_user(
        client, "doc-mem-a", "Doc Mem A"
    )
    member_b_token, _, _, member_b_email = await _register_user(
        client, "doc-mem-b", "Doc Mem B"
    )
    other_token, _, org_b_id, _ = await _register_user(client, "doc-other", "Doc Org Beta")

    await _add_member(client, owner_token, org_a_id, member_a_email, "member")
    await _add_member(client, owner_token, org_a_id, member_b_email, "member")

    # Create a project in Org A and another in Org B
    proj_a = (
        await client.post(
            f"/api/v1/orgs/{org_a_id}/projects",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"name": "Auth Docs", "key": "AUTH"},
        )
    ).json()
    proj_b = (
        await client.post(
            f"/api/v1/orgs/{org_b_id}/projects",
            headers={"Authorization": f"Bearer {other_token}"},
            json={"name": "Beta Docs", "key": "BETA"},
        )
    ).json()

    # 1. Unauthenticated upload -> 401
    unauth = await client.post(
        f"/api/v1/orgs/{org_a_id}/documents",
        files={"file": ("auth.txt", b"hello", "text/plain")},
    )
    assert unauth.status_code == 401

    # 2. Cross-org upload -> 403
    cross_org = await client.post(
        f"/api/v1/orgs/{org_a_id}/documents",
        headers={"Authorization": f"Bearer {other_token}"},
        files={"file": ("auth.txt", b"hello", "text/plain")},
    )
    assert cross_org.status_code == 403

    # 3. Cross-org project association -> 404
    cross_proj = await client.post(
        f"/api/v1/orgs/{org_a_id}/documents",
        headers={"Authorization": f"Bearer {owner_token}"},
        data={"project_id": proj_b["id"]},
        files={"file": ("auth.txt", b"hello", "text/plain")},
    )
    assert cross_proj.status_code == 404

    # 4. Unsupported extension -> 400
    bad_ext = await client.post(
        f"/api/v1/orgs/{org_a_id}/documents",
        headers={"Authorization": f"Bearer {owner_token}"},
        files={"file": ("malware.exe", b"MZ...", "application/octet-stream")},
    )
    assert bad_ext.status_code == 400

    # 5. Invalid MIME / invalid magic signature -> 400
    bad_mime = await client.post(
        f"/api/v1/orgs/{org_a_id}/documents",
        headers={"Authorization": f"Bearer {owner_token}"},
        files={"file": ("spec.pdf", b"%PDF-1.4\nhello", "image/png")},
    )
    assert bad_mime.status_code == 400

    fake_pdf = await client.post(
        f"/api/v1/orgs/{org_a_id}/documents",
        headers={"Authorization": f"Bearer {owner_token}"},
        files={"file": ("spoofed.pdf", b"MZfake-executable", "application/pdf")},
    )
    assert fake_pdf.status_code == 400

    # 6. Oversized upload -> 413
    monkeypatch.setattr(get_settings(), "MAX_DOCUMENT_SIZE_MB", 1)
    too_big = await client.post(
        f"/api/v1/orgs/{org_a_id}/documents",
        headers={"Authorization": f"Bearer {owner_token}"},
        files={"file": ("huge.txt", b"a" * (1024 * 1024 + 5), "text/plain")},
    )
    assert too_big.status_code == 413
    monkeypatch.setattr(get_settings(), "MAX_DOCUMENT_SIZE_MB", 20)

    # 7. Valid PDF, TXT, and Markdown uploads
    pdf_resp = await client.post(
        f"/api/v1/orgs/{org_a_id}/documents",
        headers={"Authorization": f"Bearer {member_a_token}"},
        data={"title": "Authentication Spec", "project_id": proj_a["id"]},
        files={"file": ("auth-spec.pdf", b"%PDF-1.4\n%%EOF", "application/pdf")},
    )
    assert pdf_resp.status_code == 201
    doc_pdf = pdf_resp.json()
    assert doc_pdf["title"] == "Authentication Spec"
    assert doc_pdf["status"] == "pending"
    assert doc_pdf["processing_version"] == 1
    assert doc_pdf["project"]["key"] == "AUTH"
    assert doc_pdf["file_key"] in fake_storage.objects
    assert fake_dispatcher.dispatched[-1] == (doc_pdf["id"], 1)

    txt_resp = await client.post(
        f"/api/v1/orgs/{org_a_id}/documents",
        headers={"Authorization": f"Bearer {owner_token}"},
        files={"file": ("runbook.txt", b"Rotate JWT secret safely.", "text/plain")},
    )
    assert txt_resp.status_code == 201
    doc_txt = txt_resp.json()

    md_resp = await client.post(
        f"/api/v1/orgs/{org_a_id}/documents",
        headers={"Authorization": f"Bearer {owner_token}"},
        files={"file": ("README.md", b"# Guide\n\nAuth details.", "application/octet-stream")},
    )
    assert md_resp.status_code == 201
    assert md_resp.json()["mime_type"] == "text/markdown"

    # 8. Listing, filtering, search, pagination
    list_all = await client.get(
        f"/api/v1/orgs/{org_a_id}/documents?limit=2&offset=0",
        headers={"Authorization": f"Bearer {member_b_token}"},
    )
    assert list_all.status_code == 200
    assert list_all.json()["total"] == 3
    assert len(list_all.json()["items"]) == 2

    filtered = await client.get(
        f"/api/v1/orgs/{org_a_id}/documents?project_id={proj_a['id']}&status=pending&q=Authentication",
        headers={"Authorization": f"Bearer {member_b_token}"},
    )
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 1
    assert filtered.json()["items"][0]["id"] == doc_pdf["id"]

    # 9. Get detail & cross-org isolation
    get_ok = await client.get(
        f"/api/v1/orgs/{org_a_id}/documents/{doc_pdf['id']}",
        headers={"Authorization": f"Bearer {member_b_token}"},
    )
    assert get_ok.status_code == 200
    get_cross = await client.get(
        f"/api/v1/orgs/{org_b_id}/documents/{doc_pdf['id']}",
        headers={"Authorization": f"Bearer {other_token}"},
    )
    assert get_cross.status_code == 404

    # 10. Download URL & unauthorized download
    dl_ok = await client.get(
        f"/api/v1/orgs/{org_a_id}/documents/{doc_pdf['id']}/download-url",
        headers={"Authorization": f"Bearer {member_b_token}"},
    )
    assert dl_ok.status_code == 200
    assert "X-Amz-Signature=mock" in dl_ok.json()["url"]

    dl_cross = await client.get(
        f"/api/v1/orgs/{org_a_id}/documents/{doc_pdf['id']}/download-url",
        headers={"Authorization": f"Bearer {other_token}"},
    )
    assert dl_cross.status_code == 403

    # 11. Reindex RBAC: member_b (non-uploader) gets 403; uploader member_a gets 200
    reindex_forbidden = await client.post(
        f"/api/v1/orgs/{org_a_id}/documents/{doc_pdf['id']}/reindex",
        headers={"Authorization": f"Bearer {member_b_token}"},
    )
    assert reindex_forbidden.status_code == 403

    reindex_ok = await client.post(
        f"/api/v1/orgs/{org_a_id}/documents/{doc_pdf['id']}/reindex",
        headers={"Authorization": f"Bearer {member_a_token}"},
    )
    assert reindex_ok.status_code == 200
    assert reindex_ok.json()["processing_version"] == 2
    assert fake_dispatcher.dispatched[-1] == (doc_pdf["id"], 2)

    # Active lease prevents duplicate concurrent reindex (409)
    doc_row = await db_session.get(Document, uuid.UUID(doc_pdf["id"]))
    assert doc_row is not None
    doc_row.status = DocumentStatus.PROCESSING.value
    doc_row.processing_lease_expires_at = datetime.now(timezone.utc) + timedelta(minutes=5)
    await db_session.flush()

    dup_reindex = await client.post(
        f"/api/v1/orgs/{org_a_id}/documents/{doc_pdf['id']}/reindex",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert dup_reindex.status_code == 409

    # 12. Delete RBAC & cross-org delete
    del_forbidden = await client.delete(
        f"/api/v1/orgs/{org_a_id}/documents/{doc_pdf['id']}",
        headers={"Authorization": f"Bearer {member_b_token}"},
    )
    assert del_forbidden.status_code == 403

    del_cross = await client.delete(
        f"/api/v1/orgs/{org_b_id}/documents/{doc_txt['id']}",
        headers={"Authorization": f"Bearer {other_token}"},
    )
    assert del_cross.status_code == 404

    del_ok = await client.delete(
        f"/api/v1/orgs/{org_a_id}/documents/{doc_pdf['id']}",
        headers={"Authorization": f"Bearer {member_a_token}"},
    )
    assert del_ok.status_code == 204
    assert doc_pdf["file_key"] not in fake_storage.objects


@pytest.mark.asyncio
async def test_s3_upload_failure_dispatch_failure_and_delete_s3_orphan_record(
    doc_client: tuple[AsyncClient, _FakeStorageService, _FakeDispatcher, AsyncSession],
) -> None:
    """Verify S3 upload failure leaves no DB row, dispatch error stays recoverable, and delete records S3 failure."""
    client, fake_storage, fake_dispatcher, db_session = doc_client
    owner_token, _, org_id, _ = await _register_user(client, "rec-owner", "Recovery Org")

    # 1. S3 upload failure -> 502 and 0 rows created
    fake_storage.fail_upload = True
    s3_fail = await client.post(
        f"/api/v1/orgs/{org_id}/documents",
        headers={"Authorization": f"Bearer {owner_token}"},
        files={"file": ("fail.txt", b"hello", "text/plain")},
    )
    assert s3_fail.status_code == 502
    rows = (
        await db_session.execute(
            select(Document).where(Document.organization_id == uuid.UUID(org_id))
        )
    ).scalars().all()
    assert len(rows) == 0
    fake_storage.fail_upload = False

    # 2. Task dispatch failure after commit -> doc saved as recoverable 'pending' with error_message
    fake_dispatcher.fail_dispatch = True
    disp_fail = await client.post(
        f"/api/v1/orgs/{org_id}/documents",
        headers={"Authorization": f"Bearer {owner_token}"},
        files={"file": ("dispatch-fail.txt", b"important docs", "text/plain")},
    )
    assert disp_fail.status_code == 201
    doc_data = disp_fail.json()
    assert doc_data["status"] == "pending"
    assert doc_data["error_message"] is not None
    fake_dispatcher.fail_dispatch = False

    # 3. DB deletion succeeds while S3 deletion fails -> 204 & durable StorageCleanupRecord stored
    fake_storage.fail_delete = True
    del_resp = await client.delete(
        f"/api/v1/orgs/{org_id}/documents/{doc_data['id']}",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert del_resp.status_code == 204
    cleanup = (
        await db_session.execute(
            select(StorageCleanupRecord).where(
                StorageCleanupRecord.file_key == doc_data["file_key"]
            )
        )
    ).scalar_one_or_none()
    assert cleanup is not None
    assert cleanup.reason == "post_delete_s3_failed"
    assert cleanup.resolved_at is None
