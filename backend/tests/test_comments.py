from collections.abc import AsyncGenerator
import uuid

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.core.redis import close_redis
from app.db.session import get_db
from app.main import app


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
async def async_client(
    db_session: AsyncSession,
) -> AsyncGenerator[AsyncClient, None]:
    """Provide an HTTPX AsyncClient wired to the isolated test session."""

    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client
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


@pytest.mark.asyncio
async def test_comments_crud_pagination_moderation_and_isolation(
    async_client: AsyncClient,
) -> None:
    """Verify comment CRUD, validation, pagination, RBAC moderation, and tenant isolation."""
    owner_token, owner_id, org_a_id, _ = await _register_user(
        async_client, "cmt-owner", "Comments Org A"
    )
    admin_token, _, _, admin_email = await _register_user(
        async_client, "cmt-admin", "Admin Temp Org"
    )
    m1_token, m1_id, _, m1_email = await _register_user(
        async_client, "cmt-m1", "M1 Temp Org"
    )
    m2_token, m2_id, _, m2_email = await _register_user(
        async_client, "cmt-m2", "M2 Temp Org"
    )
    other_token, _, org_b_id, _ = await _register_user(
        async_client, "cmt-other", "Comments Org B"
    )

    # Add admin, member 1, and member 2 to Org A
    for email, role in [
        (admin_email, "admin"),
        (m1_email, "member"),
        (m2_email, "member"),
    ]:
        add_resp = await async_client.post(
            f"/api/v1/orgs/{org_a_id}/members",
            json={"email": email, "role": role},
            headers={"Authorization": f"Bearer {owner_token}"},
        )
        assert add_resp.status_code == 201

    # Create project and two issues
    proj_resp = await async_client.post(
        f"/api/v1/orgs/{org_a_id}/projects",
        json={"name": "API", "key": "API"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    project_id = proj_resp.json()["id"]

    iss1_resp = await async_client.post(
        f"/api/v1/orgs/{org_a_id}/projects/{project_id}/issues",
        json={"title": "Issue One"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    issue_1_id = iss1_resp.json()["id"]

    iss2_resp = await async_client.post(
        f"/api/v1/orgs/{org_a_id}/projects/{project_id}/issues",
        json={"title": "Issue Two"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    issue_2_id = iss2_resp.json()["id"]

    # Unauthenticated request rejected (401)
    assert (
        await async_client.get(
            f"/api/v1/orgs/{org_a_id}/issues/{issue_1_id}/comments"
        )
    ).status_code == 401

    # Empty, whitespace-only, and over-limit bodies rejected (422)
    for bad_body in ["", "   \n\t  ", "x" * 10001]:
        bad_resp = await async_client.post(
            f"/api/v1/orgs/{org_a_id}/issues/{issue_1_id}/comments",
            json={"body": bad_body},
            headers={"Authorization": f"Bearer {m1_token}"},
        )
        assert bad_resp.status_code == 422

    # Member 1 creates 3 comments (spoofed author_id is ignored)
    created_ids: list[str] = []
    for idx in range(1, 4):
        c_resp = await async_client.post(
            f"/api/v1/orgs/{org_a_id}/issues/{issue_1_id}/comments",
            json={"body": f"Comment #{idx}", "author_id": owner_id},
            headers={"Authorization": f"Bearer {m1_token}"},
        )
        assert c_resp.status_code == 201
        c_data = c_resp.json()
        assert c_data["author"]["id"] == m1_id
        assert c_data["issue_id"] == issue_1_id
        created_ids.append(c_data["id"])

    # Issue detail reflects comment_count == 3
    iss_detail = await async_client.get(
        f"/api/v1/orgs/{org_a_id}/issues/{issue_1_id}",
        headers={"Authorization": f"Bearer {m2_token}"},
    )
    assert iss_detail.json()["comment_count"] == 3

    # Issue 2 has 0 comments (no cross-issue bleed)
    iss2_comments = await async_client.get(
        f"/api/v1/orgs/{org_a_id}/issues/{issue_2_id}/comments",
        headers={"Authorization": f"Bearer {m1_token}"},
    )
    assert iss2_comments.status_code == 200
    assert iss2_comments.json()["total"] == 0

    # Pagination on Issue 1 comments (limit=2, offset=1)
    page_resp = await async_client.get(
        f"/api/v1/orgs/{org_a_id}/issues/{issue_1_id}/comments?limit=2&offset=1",
        headers={"Authorization": f"Bearer {m2_token}"},
    )
    assert page_resp.status_code == 200
    page_data = page_resp.json()
    assert page_data["total"] == 3
    assert [c["body"] for c in page_data["items"]] == [
        "Comment #2",
        "Comment #3",
    ]

    comment_1_id, comment_2_id, comment_3_id = created_ids

    # Author (m1) can edit own comment
    edit_own = await async_client.patch(
        f"/api/v1/orgs/{org_a_id}/comments/{comment_1_id}",
        json={"body": "Comment #1 edited by author"},
        headers={"Authorization": f"Bearer {m1_token}"},
    )
    assert edit_own.status_code == 200
    assert edit_own.json()["body"] == "Comment #1 edited by author"

    # Another regular member (m2) cannot edit or delete m1's comment (403)
    assert (
        await async_client.patch(
            f"/api/v1/orgs/{org_a_id}/comments/{comment_1_id}",
            json={"body": "Tampered"},
            headers={"Authorization": f"Bearer {m2_token}"},
        )
    ).status_code == 403
    assert (
        await async_client.delete(
            f"/api/v1/orgs/{org_a_id}/comments/{comment_1_id}",
            headers={"Authorization": f"Bearer {m2_token}"},
        )
    ).status_code == 403

    # Admin can moderate (edit) m1's comment (200)
    admin_edit = await async_client.patch(
        f"/api/v1/orgs/{org_a_id}/comments/{comment_2_id}",
        json={"body": "Moderated by admin"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert admin_edit.status_code == 200
    assert admin_edit.json()["body"] == "Moderated by admin"

    # Cross-organization isolation: Org B user gets 403 on Org A and 404 under Org B path
    assert (
        await async_client.get(
            f"/api/v1/orgs/{org_a_id}/issues/{issue_1_id}/comments",
            headers={"Authorization": f"Bearer {other_token}"},
        )
    ).status_code == 403
    assert (
        await async_client.get(
            f"/api/v1/orgs/{org_b_id}/issues/{issue_1_id}/comments",
            headers={"Authorization": f"Bearer {other_token}"},
        )
    ).status_code == 404
    assert (
        await async_client.patch(
            f"/api/v1/orgs/{org_b_id}/comments/{comment_1_id}",
            json={"body": "Cross org edit"},
            headers={"Authorization": f"Bearer {other_token}"},
        )
    ).status_code == 404

    # Author deletes comment_1 (204)
    assert (
        await async_client.delete(
            f"/api/v1/orgs/{org_a_id}/comments/{comment_1_id}",
            headers={"Authorization": f"Bearer {m1_token}"},
        )
    ).status_code == 204

    # Owner moderates (deletes) comment_3 (204)
    assert (
        await async_client.delete(
            f"/api/v1/orgs/{org_a_id}/comments/{comment_3_id}",
            headers={"Authorization": f"Bearer {owner_token}"},
        )
    ).status_code == 204
