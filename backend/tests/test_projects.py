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
from app.models.issue import Comment, Issue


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
async def test_projects_crud_key_normalization_and_rbac(
    async_client: AsyncClient,
) -> None:
    """Verify project CRUD, uppercase key normalization, uniqueness, and RBAC."""
    owner_token, _, org_a_id, _ = await _register_user(
        async_client, "proj-owner", "Org Alpha"
    )
    member_token, _, _, member_email = await _register_user(
        async_client, "proj-member", "Org Member"
    )
    other_token, _, org_b_id, _ = await _register_user(
        async_client, "proj-other", "Org Beta"
    )

    # Add member to Org Alpha
    add_member = await async_client.post(
        f"/api/v1/orgs/{org_a_id}/members",
        json={"email": member_email, "role": "member"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert add_member.status_code == 201

    # Unauthenticated request rejected (401)
    unauth = await async_client.get(f"/api/v1/orgs/{org_a_id}/projects")
    assert unauth.status_code == 401

    # Member cannot create project (403)
    member_create = await async_client.post(
        f"/api/v1/orgs/{org_a_id}/projects",
        json={"name": "Core API", "key": "api"},
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert member_create.status_code == 403

    # Invalid project key format rejected (422)
    bad_key = await async_client.post(
        f"/api/v1/orgs/{org_a_id}/projects",
        json={"name": "Bad Key", "key": "123"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert bad_key.status_code == 422

    # Lowercase key normalized to uppercase DEV
    create_resp = await async_client.post(
        f"/api/v1/orgs/{org_a_id}/projects",
        json={
            "name": "DevDesk Core",
            "key": " dev ",
            "description": "Main platform",
        },
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert create_resp.status_code == 201
    proj = create_resp.json()
    assert proj["key"] == "DEV"
    assert proj["issue_count"] == 0
    assert proj["open_issue_count"] == 0
    project_id = proj["id"]

    # Duplicate key within same org rejected (409)
    dup_resp = await async_client.post(
        f"/api/v1/orgs/{org_a_id}/projects",
        json={"name": "Duplicate", "key": "DEV"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert dup_resp.status_code == 409

    # Same key allowed in a different organization (201)
    other_create = await async_client.post(
        f"/api/v1/orgs/{org_b_id}/projects",
        json={"name": "Beta Core", "key": "DEV"},
        headers={"Authorization": f"Bearer {other_token}"},
    )
    assert other_create.status_code == 201

    # Member can list and read projects (200)
    list_resp = await async_client.get(
        f"/api/v1/orgs/{org_a_id}/projects",
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1

    get_resp = await async_client.get(
        f"/api/v1/orgs/{org_a_id}/projects/{project_id}",
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert get_resp.status_code == 200
    assert get_resp.json()["name"] == "DevDesk Core"

    # Cross-org access rejected (403)
    cross_org = await async_client.get(
        f"/api/v1/orgs/{org_a_id}/projects/{project_id}",
        headers={"Authorization": f"Bearer {other_token}"},
    )
    assert cross_org.status_code == 403

    # Member cannot update or delete (403)
    assert (
        await async_client.patch(
            f"/api/v1/orgs/{org_a_id}/projects/{project_id}",
            json={"name": "Member Edit"},
            headers={"Authorization": f"Bearer {member_token}"},
        )
    ).status_code == 403
    assert (
        await async_client.delete(
            f"/api/v1/orgs/{org_a_id}/projects/{project_id}",
            headers={"Authorization": f"Bearer {member_token}"},
        )
    ).status_code == 403

    # Owner updates project (200)
    patch_resp = await async_client.patch(
        f"/api/v1/orgs/{org_a_id}/projects/{project_id}",
        json={"name": "DevDesk Platform", "description": "Updated desc"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["name"] == "DevDesk Platform"
    assert patch_resp.json()["key"] == "DEV"

    # Owner deletes empty project (204)
    del_resp = await async_client.delete(
        f"/api/v1/orgs/{org_a_id}/projects/{project_id}",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert del_resp.status_code == 204


@pytest.mark.asyncio
async def test_prevent_project_deletion_with_issues_and_allow_org_deletion(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Verify RESTRICT blocks project deletion with issues, while org deletion cleans up cleanly."""
    owner_token, owner_id, org_id, _ = await _register_user(
        async_client, "del-owner", "Deletion Org"
    )
    proj_resp = await async_client.post(
        f"/api/v1/orgs/{org_id}/projects",
        json={"name": "Protected Project", "key": "PROT"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert proj_resp.status_code == 201
    project_id = proj_resp.json()["id"]

    # Insert an issue + comment directly in DB to verify RESTRICT & org cleanup
    issue = Issue(
        project_id=uuid.UUID(project_id),
        organization_id=uuid.UUID(org_id),
        issue_number=1,
        title="Existing issue",
        type="task",
        status="todo",
        priority="medium",
        reporter_id=uuid.UUID(owner_id),
    )
    db_session.add(issue)
    await db_session.flush()

    comment = Comment(
        issue_id=issue.id,
        organization_id=uuid.UUID(org_id),
        author_id=uuid.UUID(owner_id),
        body="Important discussion",
    )
    db_session.add(comment)
    await db_session.commit()

    # Project stats reflect the existing issue
    proj_detail = await async_client.get(
        f"/api/v1/orgs/{org_id}/projects/{project_id}",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert proj_detail.status_code == 200
    assert proj_detail.json()["issue_count"] == 1
    assert proj_detail.json()["open_issue_count"] == 1

    # Deleting project containing issues must fail with 409
    blocked_delete = await async_client.delete(
        f"/api/v1/orgs/{org_id}/projects/{project_id}",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert blocked_delete.status_code == 409

    # Deleting the entire organization must clean up comments -> issues -> projects cleanly (204)
    org_delete = await async_client.delete(
        f"/api/v1/orgs/{org_id}",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert org_delete.status_code == 204
