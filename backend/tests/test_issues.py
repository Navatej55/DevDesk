import asyncio
from collections.abc import AsyncGenerator
import uuid

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.core.redis import close_redis
from app.core.security import hash_password
from app.db.session import get_db
from app.main import app
from app.models.organization import MembershipRole
from app.models.user import User
from app.repositories.organization_repository import OrganizationRepository
from app.repositories.project_repository import ProjectRepository
from app.schemas.issue import IssueCreate
from app.services.issue_service import IssueService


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
async def test_issues_crud_filtering_validation_and_rbac(
    async_client: AsyncClient,
) -> None:
    """Verify issue creation, validation, filtering, stats, and RBAC."""
    owner_token, owner_id, org_a_id, _ = await _register_user(
        async_client, "iss-owner", "Issue Org Alpha"
    )
    member_token, member_id, _, member_email = await _register_user(
        async_client, "iss-member", "Issue Org Member"
    )
    other_token, other_id, org_b_id, _ = await _register_user(
        async_client, "iss-other", "Issue Org Beta"
    )

    # Add member to Org Alpha
    add_member = await async_client.post(
        f"/api/v1/orgs/{org_a_id}/members",
        json={"email": member_email, "role": "member"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert add_member.status_code == 201

    # Owner creates project DEV
    proj_resp = await async_client.post(
        f"/api/v1/orgs/{org_a_id}/projects",
        json={"name": "DevDesk", "key": "DEV"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert proj_resp.status_code == 201
    project_id = proj_resp.json()["id"]

    # Unauthenticated access rejected (401)
    assert (await async_client.get(f"/api/v1/orgs/{org_a_id}/issues")).status_code == 401

    # Invalid controlled fields rejected (422)
    assert (
        await async_client.post(
            f"/api/v1/orgs/{org_a_id}/projects/{project_id}/issues",
            json={"title": "Bad Status", "status": "blocked"},
            headers={"Authorization": f"Bearer {owner_token}"},
        )
    ).status_code == 422
    assert (
        await async_client.post(
            f"/api/v1/orgs/{org_a_id}/projects/{project_id}/issues",
            json={"title": "Bad Priority", "priority": "critical"},
            headers={"Authorization": f"Bearer {owner_token}"},
        )
    ).status_code == 422
    assert (
        await async_client.post(
            f"/api/v1/orgs/{org_a_id}/projects/{project_id}/issues",
            json={"title": "Bad Type", "type": "epic"},
            headers={"Authorization": f"Bearer {owner_token}"},
        )
    ).status_code == 422

    # Non-existent assignee and cross-organization assignee rejected (400)
    assert (
        await async_client.post(
            f"/api/v1/orgs/{org_a_id}/projects/{project_id}/issues",
            json={"title": "Unknown Assignee", "assignee_id": str(uuid.uuid4())},
            headers={"Authorization": f"Bearer {owner_token}"},
        )
    ).status_code == 400

    assert (
        await async_client.post(
            f"/api/v1/orgs/{org_a_id}/projects/{project_id}/issues",
            json={"title": "Cross Org Assignee", "assignee_id": other_id},
            headers={"Authorization": f"Bearer {owner_token}"},
        )
    ).status_code == 400

    # Reporter cannot be spoofed (even if reporter_id is sent in JSON, auth user wins)
    issue_1_resp = await async_client.post(
        f"/api/v1/orgs/{org_a_id}/projects/{project_id}/issues",
        json={
            "title": "Fix JWT refresh race condition",
            "description": "Investigate rotation lock",
            "type": "bug",
            "status": "todo",
            "priority": "urgent",
            "assignee_id": member_id,
            "reporter_id": other_id,
        },
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert issue_1_resp.status_code == 201
    issue_1 = issue_1_resp.json()
    assert issue_1["issue_number"] == 1
    assert issue_1["issue_key"] == "DEV-1"
    assert issue_1["reporter"]["id"] == owner_id
    assert issue_1["assignee"]["id"] == member_id

    # Member creates sequential issue DEV-2
    issue_2_resp = await async_client.post(
        f"/api/v1/orgs/{org_a_id}/projects/{project_id}/issues",
        json={
            "title": "Build Kanban UI",
            "type": "task",
            "status": "in_progress",
            "priority": "medium",
        },
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert issue_2_resp.status_code == 201
    issue_2 = issue_2_resp.json()
    assert issue_2["issue_number"] == 2
    assert issue_2["issue_key"] == "DEV-2"
    assert issue_2["reporter"]["id"] == member_id

    # Filtering & search (My Issues via assignee_id=me)
    my_issues = await async_client.get(
        f"/api/v1/orgs/{org_a_id}/issues?assignee_id=me",
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert my_issues.status_code == 200
    assert my_issues.json()["total"] == 1
    assert my_issues.json()["items"][0]["issue_key"] == "DEV-1"

    search_bugs = await async_client.get(
        f"/api/v1/orgs/{org_a_id}/issues?type=bug&q=refresh",
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert search_bugs.status_code == 200
    assert search_bugs.json()["total"] == 1

    # Stats endpoint
    stats_resp = await async_client.get(
        f"/api/v1/orgs/{org_a_id}/issues/stats",
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert stats_resp.status_code == 200
    assert stats_resp.json() == {
        "total_issues": 2,
        "open_issues": 2,
        "assigned_to_me_open": 1,
    }

    # Member updates issue status (200)
    patch_resp = await async_client.patch(
        f"/api/v1/orgs/{org_a_id}/issues/{issue_1['id']}",
        json={"status": "done"},
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["status"] == "done"

    # Cross-org access to issue rejected (403)
    assert (
        await async_client.get(
            f"/api/v1/orgs/{org_a_id}/issues/{issue_1['id']}",
            headers={"Authorization": f"Bearer {other_token}"},
        )
    ).status_code == 403
    assert (
        await async_client.get(
            f"/api/v1/orgs/{org_b_id}/issues/{issue_1['id']}",
            headers={"Authorization": f"Bearer {other_token}"},
        )
    ).status_code == 404

    # Member cannot delete issue reported by owner (403)
    assert (
        await async_client.delete(
            f"/api/v1/orgs/{org_a_id}/issues/{issue_1['id']}",
            headers={"Authorization": f"Bearer {member_token}"},
        )
    ).status_code == 403

    # Member CAN delete issue they reported (DEV-2 -> 204)
    assert (
        await async_client.delete(
            f"/api/v1/orgs/{org_a_id}/issues/{issue_2['id']}",
            headers={"Authorization": f"Bearer {member_token}"},
        )
    ).status_code == 204

    # Owner CAN delete any issue (DEV-1 -> 204)
    assert (
        await async_client.delete(
            f"/api/v1/orgs/{org_a_id}/issues/{issue_1['id']}",
            headers={"Authorization": f"Bearer {owner_token}"},
        )
    ).status_code == 204


@pytest.mark.asyncio
async def test_concurrent_issue_numbering_in_real_postgresql() -> None:
    """Verify SELECT FOR UPDATE serializes concurrent inserts in same & different projects."""
    settings = get_settings()
    engine = create_async_engine(settings.DATABASE_URL, poolclass=NullPool)
    session_factory = async_sessionmaker(
        bind=engine, class_=AsyncSession, expire_on_commit=False
    )

    org_id: uuid.UUID | None = None
    user_id: uuid.UUID | None = None

    try:
        # Setup committed test org, user, and 2 projects in real PostgreSQL
        async with session_factory() as setup_db:
            user = User(
                email=f"conc-{uuid.uuid4().hex[:8]}@example.com",
                hashed_password=hash_password("StrongPassword123!"),
                full_name="Concurrency Tester",
            )
            setup_db.add(user)
            await setup_db.flush()
            user_id = user.id

            org_repo = OrganizationRepository(setup_db)
            org, _ = await org_repo.create_with_owner(
                name="Concurrency Org",
                slug=f"conc-org-{uuid.uuid4().hex[:8]}",
                owner_id=user.id,
            )
            org_id = org.id

            proj_repo = ProjectRepository(setup_db)
            proj_a = await proj_repo.create(
                organization_id=org.id, name="Project A", key="PROJA", description=None
            )
            proj_b = await proj_repo.create(
                organization_id=org.id, name="Project B", key="PROJB", description=None
            )
            await setup_db.commit()
            proj_a_id = proj_a.id
            proj_b_id = proj_b.id

        async def _create_concurrent_issue(
            target_project_id: uuid.UUID, idx: int
        ) -> int:
            async with session_factory() as task_db:
                actor = await task_db.get(User, user_id)
                assert actor is not None
                resp = await IssueService(task_db).create_issue(
                    org_id=org_id,  # type: ignore[arg-type]
                    project_id=target_project_id,
                    current_user=actor,
                    payload=IssueCreate(title=f"Concurrent issue {idx}"),
                )
                return resp.issue_number

        # 1. Fire 8 simultaneous issue creations on Project A
        same_project_numbers = await asyncio.gather(
            *[_create_concurrent_issue(proj_a_id, i) for i in range(8)]
        )
        assert sorted(same_project_numbers) == list(range(1, 9))

        # 2. Fire 4 more on Project A AND 4 on Project B simultaneously
        mixed_results = await asyncio.gather(
            *[_create_concurrent_issue(proj_a_id, 100 + i) for i in range(4)],
            *[_create_concurrent_issue(proj_b_id, 200 + i) for i in range(4)],
        )
        assert sorted(mixed_results[:4]) == [9, 10, 11, 12]
        assert sorted(mixed_results[4:]) == [1, 2, 3, 4]
    finally:
        # Clean up committed test data from PostgreSQL
        async with session_factory() as cleanup_db:
            if org_id is not None:
                org_repo = OrganizationRepository(cleanup_db)
                org_obj = await org_repo.get_by_id(org_id)
                if org_obj is not None:
                    await org_repo.delete(org_obj)
            if user_id is not None:
                user_obj = await cleanup_db.get(User, user_id)
                if user_obj is not None:
                    await cleanup_db.delete(user_obj)
            await cleanup_db.commit()
        await engine.dispose()
