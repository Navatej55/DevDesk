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


@pytest.mark.asyncio
async def test_register_login_and_me_flow(async_client: AsyncClient) -> None:
    """Registering creates user + owner org, and login/me return matching context."""
    unique_email = f"dev-{uuid.uuid4().hex[:8]}@example.com"
    register_payload = {
        "email": unique_email,
        "password": "StrongPassword123!",
        "full_name": "Aarav Sharma",
        "organization_name": "Acme Engineering",
    }

    reg_resp = await async_client.post("/api/v1/auth/register", json=register_payload)
    assert reg_resp.status_code == 201
    reg_data = reg_resp.json()
    assert reg_data["token_type"] == "bearer"
    assert reg_data["access_token"]
    assert reg_data["user"]["email"] == unique_email
    assert len(reg_data["user"]["organizations"]) == 1
    assert reg_data["user"]["organizations"][0]["role"] == "owner"

    # Duplicate email should fail with 409
    dup_resp = await async_client.post("/api/v1/auth/register", json=register_payload)
    assert dup_resp.status_code == 409

    # Wrong password should fail with 401
    bad_login = await async_client.post(
        "/api/v1/auth/login",
        json={"email": unique_email, "password": "WrongPassword!"},
    )
    assert bad_login.status_code == 401

    # Valid login should issue token
    login_resp = await async_client.post(
        "/api/v1/auth/login",
        json={"email": unique_email, "password": "StrongPassword123!"},
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]

    # /auth/me without token should fail with 401
    unauth_me = await async_client.get("/api/v1/auth/me")
    assert unauth_me.status_code == 401

    # /auth/me with token should return user and orgs
    me_resp = await async_client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == unique_email


@pytest.mark.asyncio
async def test_create_and_isolate_organizations(async_client: AsyncClient) -> None:
    """Users can create workspaces and cannot access orgs they do not belong to."""
    user_a_resp = await async_client.post(
        "/api/v1/auth/register",
        json={
            "email": f"usera-{uuid.uuid4().hex[:8]}@example.com",
            "password": "StrongPassword123!",
            "full_name": "User Alpha",
            "organization_name": "Alpha Org",
        },
    )
    token_a = user_a_resp.json()["access_token"]

    # Create a second workspace for User A
    create_org_resp = await async_client.post(
        "/api/v1/orgs",
        json={"name": "Alpha Labs"},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert create_org_resp.status_code == 201
    org_a2_id = create_org_resp.json()["id"]

    # Register User B
    user_b_resp = await async_client.post(
        "/api/v1/auth/register",
        json={
            "email": f"userb-{uuid.uuid4().hex[:8]}@example.com",
            "password": "StrongPassword123!",
            "full_name": "User Beta",
            "organization_name": "Beta Org",
        },
    )
    token_b = user_b_resp.json()["access_token"]

    # User B should receive 403 when trying to access User A's workspace
    forbidden_resp = await async_client.get(
        f"/api/v1/orgs/{org_a2_id}",
        headers={"Authorization": f"Bearer {token_b}"},
    )
    assert forbidden_resp.status_code == 403


@pytest.mark.asyncio
async def test_profile_org_and_member_crud_rbac(async_client: AsyncClient) -> None:
    """Verify PATCH/DELETE on profile, orgs, and members with strict RBAC."""
    owner_email = f"owner-{uuid.uuid4().hex[:8]}@example.com"
    member_email = f"member-{uuid.uuid4().hex[:8]}@example.com"

    owner_reg = await async_client.post(
        "/api/v1/auth/register",
        json={
            "email": owner_email,
            "password": "StrongPassword123!",
            "full_name": "Owner Original",
            "organization_name": "Core Platform",
        },
    )
    owner_token = owner_reg.json()["access_token"]
    owner_id = owner_reg.json()["user"]["id"]
    org_id = owner_reg.json()["user"]["organizations"][0]["id"]

    member_reg = await async_client.post(
        "/api/v1/auth/register",
        json={
            "email": member_email,
            "password": "StrongPassword123!",
            "full_name": "Team Member",
            "organization_name": "Other Org",
        },
    )
    member_token = member_reg.json()["access_token"]
    member_id = member_reg.json()["user"]["id"]

    # Update profile name via PATCH /auth/me
    patch_me = await async_client.patch(
        "/api/v1/auth/me",
        json={"full_name": "Owner Updated"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert patch_me.status_code == 200
    assert patch_me.json()["full_name"] == "Owner Updated"

    # Owner adds member to Core Platform
    add_member = await async_client.post(
        f"/api/v1/orgs/{org_id}/members",
        json={"email": member_email, "role": "member"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert add_member.status_code == 201
    assert add_member.json()["role"] == "member"

    # List members shows both owner and member
    list_members = await async_client.get(
        f"/api/v1/orgs/{org_id}/members",
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert list_members.status_code == 200
    assert len(list_members.json()) == 2

    # Member cannot rename org (403)
    member_rename = await async_client.patch(
        f"/api/v1/orgs/{org_id}",
        json={"name": "Hijacked Name"},
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert member_rename.status_code == 403

    # Owner renames org (200)
    owner_rename = await async_client.patch(
        f"/api/v1/orgs/{org_id}",
        json={"name": "Core Platform v2"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert owner_rename.status_code == 200
    assert owner_rename.json()["name"] == "Core Platform v2"

    # Owner promotes member to admin
    promote_resp = await async_client.patch(
        f"/api/v1/orgs/{org_id}/members/{member_id}",
        json={"role": "admin"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert promote_resp.status_code == 200
    assert promote_resp.json()["role"] == "admin"

    # Sole owner cannot be demoted (400)
    demote_owner = await async_client.patch(
        f"/api/v1/orgs/{org_id}/members/{owner_id}",
        json={"role": "admin"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert demote_owner.status_code == 400

    # Admin cannot delete the organization (403)
    admin_delete_org = await async_client.delete(
        f"/api/v1/orgs/{org_id}",
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert admin_delete_org.status_code == 403

    # Owner removes member (204)
    remove_member = await async_client.delete(
        f"/api/v1/orgs/{org_id}/members/{member_id}",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert remove_member.status_code == 204

    # Owner deletes organization (204)
    delete_org = await async_client.delete(
        f"/api/v1/orgs/{org_id}",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert delete_org.status_code == 204


@pytest.mark.asyncio
async def test_tokenized_workspace_invitations_flow(
    async_client: AsyncClient,
) -> None:
    """Verify creating, previewing, accepting (new & existing users), and revoking invites."""
    owner_email = f"inv-owner-{uuid.uuid4().hex[:8]}@example.com"
    new_teammate_email = f"inv-new-{uuid.uuid4().hex[:8]}@example.com"
    existing_email = f"inv-exist-{uuid.uuid4().hex[:8]}@example.com"
    revoked_email = f"inv-rev-{uuid.uuid4().hex[:8]}@example.com"

    owner_reg = await async_client.post(
        "/api/v1/auth/register",
        json={
            "email": owner_email,
            "password": "StrongPassword123!",
            "full_name": "Invite Owner",
            "organization_name": "Invite Org",
        },
    )
    owner_token = owner_reg.json()["access_token"]
    org_id = owner_reg.json()["user"]["organizations"][0]["id"]

    # 1. Invite an unregistered teammate
    create_inv = await async_client.post(
        f"/api/v1/orgs/{org_id}/invitations",
        json={"email": new_teammate_email, "role": "member"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert create_inv.status_code == 201
    inv_data = create_inv.json()
    token_new = inv_data["token"]
    assert inv_data["invite_url"].endswith(f"/invite/{token_new}")

    # Duplicate pending invite should return 409
    dup_inv = await async_client.post(
        f"/api/v1/orgs/{org_id}/invitations",
        json={"email": new_teammate_email, "role": "member"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert dup_inv.status_code == 409

    # 2. Preview invitation (unauthenticated)
    preview = await async_client.get(f"/api/v1/invitations/{token_new}")
    assert preview.status_code == 200
    assert preview.json()["user_exists"] is False
    assert preview.json()["organization_name"] == "Invite Org"

    # 3. New teammate registers directly via invite (no workspace created!)
    accept_reg = await async_client.post(
        f"/api/v1/invitations/{token_new}/register",
        json={"full_name": "New Teammate", "password": "StrongPassword123!"},
    )
    assert accept_reg.status_code == 201
    teammate_orgs = accept_reg.json()["user"]["organizations"]
    assert len(teammate_orgs) == 1
    assert teammate_orgs[0]["id"] == org_id
    assert teammate_orgs[0]["role"] == "member"

    # Reusing accepted invitation returns 400
    reuse_resp = await async_client.post(
        f"/api/v1/invitations/{token_new}/register",
        json={"full_name": "Someone Else", "password": "StrongPassword123!"},
    )
    assert reuse_resp.status_code == 400

    # 4. Existing user invited and accepts via /accept
    existing_reg = await async_client.post(
        "/api/v1/auth/register",
        json={
            "email": existing_email,
            "password": "StrongPassword123!",
            "full_name": "Existing User",
            "organization_name": "Personal Org",
        },
    )
    existing_token = existing_reg.json()["access_token"]

    inv_existing = await async_client.post(
        f"/api/v1/orgs/{org_id}/invitations",
        json={"email": existing_email, "role": "admin"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert inv_existing.status_code == 201
    token_exist = inv_existing.json()["token"]

    # Matching user sees the pending invitation in /invitations/pending
    pending_resp = await async_client.get(
        "/api/v1/invitations/pending",
        headers={"Authorization": f"Bearer {existing_token}"},
    )
    assert pending_resp.status_code == 200
    assert len(pending_resp.json()) == 1
    assert pending_resp.json()[0]["organization_id"] == org_id

    # Wrong user trying to accept gets 403
    wrong_accept = await async_client.post(
        f"/api/v1/invitations/{token_exist}/accept",
        headers={"Authorization": f"Bearer {accept_reg.json()['access_token']}"},
    )
    assert wrong_accept.status_code == 403

    # Matching user accepts cleanly
    good_accept = await async_client.post(
        f"/api/v1/invitations/{token_exist}/accept",
        headers={"Authorization": f"Bearer {existing_token}"},
    )
    assert good_accept.status_code == 200
    assert good_accept.json()["id"] == org_id
    assert good_accept.json()["role"] == "admin"

    # After acceptance, pending list is empty
    pending_after = await async_client.get(
        "/api/v1/invitations/pending",
        headers={"Authorization": f"Bearer {existing_token}"},
    )
    assert pending_after.status_code == 200
    assert pending_after.json() == []

    # 4b. Test declining an invitation as another existing user
    decliner_email = f"inv-decline-{uuid.uuid4().hex[:8]}@example.com"
    decliner_reg = await async_client.post(
        "/api/v1/auth/register",
        json={
            "email": decliner_email,
            "password": "StrongPassword123!",
            "full_name": "Decliner User",
            "organization_name": "Decliner Org",
        },
    )
    decliner_token = decliner_reg.json()["access_token"]
    inv_decline = await async_client.post(
        f"/api/v1/orgs/{org_id}/invitations",
        json={"email": decliner_email, "role": "member"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    decline_token_val = inv_decline.json()["token"]
    decline_resp = await async_client.post(
        f"/api/v1/invitations/{decline_token_val}/decline",
        headers={"Authorization": f"Bearer {decliner_token}"},
    )
    assert decline_resp.status_code == 204
    pending_decliner = await async_client.get(
        "/api/v1/invitations/pending",
        headers={"Authorization": f"Bearer {decliner_token}"},
    )
    assert pending_decliner.json() == []

    # 5. Revoke a pending invitation
    inv_rev = await async_client.post(
        f"/api/v1/orgs/{org_id}/invitations",
        json={"email": revoked_email, "role": "member"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    rev_id = inv_rev.json()["id"]
    rev_token = inv_rev.json()["token"]

    revoke_resp = await async_client.delete(
        f"/api/v1/orgs/{org_id}/invitations/{rev_id}",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert revoke_resp.status_code == 204

    preview_rev = await async_client.get(f"/api/v1/invitations/{rev_token}")
    assert preview_rev.status_code == 200
    assert preview_rev.json()["status"] == "revoked"


@pytest.mark.asyncio
async def test_refresh_rotation_reuse_detection_and_logout(
    async_client: AsyncClient,
) -> None:
    """Verify HttpOnly refresh rotation, reuse family revocation, and Redis logout."""
    settings = get_settings()
    email = f"session-{uuid.uuid4().hex[:8]}@example.com"
    password = "StrongPassword123!"

    reg_resp = await async_client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": password,
            "full_name": "Session Tester",
            "organization_name": "Session Org",
        },
    )
    assert reg_resp.status_code == 201
    cookie_1 = reg_resp.cookies.get(settings.REFRESH_COOKIE_NAME)
    assert cookie_1
    assert reg_resp.cookies.get(settings.SESSION_HINT_COOKIE_NAME) == "1"

    # Rotate refresh token using cookie_1
    async_client.cookies.set(settings.REFRESH_COOKIE_NAME, cookie_1)
    refresh_1 = await async_client.post("/api/v1/auth/refresh")
    assert refresh_1.status_code == 200
    cookie_2 = refresh_1.cookies.get(settings.REFRESH_COOKIE_NAME)
    assert cookie_2 and cookie_2 != cookie_1

    # Replaying already-rotated cookie_1 triggers reuse detection (401)
    async_client.cookies.set(settings.REFRESH_COOKIE_NAME, cookie_1)
    replay_resp = await async_client.post("/api/v1/auth/refresh")
    assert replay_resp.status_code == 401

    # Entire family was revoked, so cookie_2 is now invalid too (401)
    async_client.cookies.set(settings.REFRESH_COOKIE_NAME, cookie_2)
    family_revoked_resp = await async_client.post("/api/v1/auth/refresh")
    assert family_revoked_resp.status_code == 401

    # Sign in again and test server-side logout revocation
    login_resp = await async_client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert login_resp.status_code == 200
    access_token = login_resp.json()["access_token"]
    cookie_3 = login_resp.cookies.get(settings.REFRESH_COOKIE_NAME)
    assert cookie_3

    async_client.cookies.set(settings.REFRESH_COOKIE_NAME, cookie_3)
    logout_resp = await async_client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert logout_resp.status_code == 204
    assert not logout_resp.cookies.get(settings.SESSION_HINT_COOKIE_NAME)

    # Revoked access token jti should now fail /auth/me (401)
    revoked_me = await async_client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert revoked_me.status_code == 401

    # Revoked refresh cookie_3 should fail /auth/refresh (401)
    async_client.cookies.set(settings.REFRESH_COOKIE_NAME, cookie_3)
    revoked_refresh = await async_client.post("/api/v1/auth/refresh")
    assert revoked_refresh.status_code == 401


@pytest.mark.asyncio
async def test_security_hardening_guards_and_rate_limit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify production config guard, Redis revocation fail-closed option, and rate limiting."""
    from unittest.mock import AsyncMock, patch

    from fastapi import HTTPException
    from redis.exceptions import ConnectionError as RedisConnectionError

    from app.core.config import Settings
    from app.core.rate_limit import enforce_rate_limit
    from app.core.redis import get_redis, is_jti_blacklisted

    # 1. Production environment must reject placeholder SECRET_KEY or COOKIE_SECURE=False
    with pytest.raises(ValueError, match="SECRET_KEY"):
        Settings(
            ENVIRONMENT="production",
            SECRET_KEY="change_me_generate_a_long_random_string",
            COOKIE_SECURE=True,
        )

    with pytest.raises(ValueError, match="COOKIE_SECURE"):
        Settings(
            ENVIRONMENT="production",
            SECRET_KEY="x" * 40,
            COOKIE_SECURE=False,
        )

    prod_ok = Settings(
        ENVIRONMENT="production",
        SECRET_KEY="x" * 40,
        COOKIE_SECURE=True,
    )
    assert prod_ok.COOKIE_SECURE is True

    # 2. Redis jti check should fail closed (503) when AUTH_FAIL_CLOSED_ON_REDIS_ERROR=True
    broken_redis = AsyncMock()
    broken_redis.exists.side_effect = RedisConnectionError("redis down")
    with patch("app.core.redis.get_redis", return_value=broken_redis):
        monkeypatch.setattr(get_settings(), "AUTH_FAIL_CLOSED_ON_REDIS_ERROR", False)
        assert await is_jti_blacklisted("some-jti") is False

        monkeypatch.setattr(get_settings(), "AUTH_FAIL_CLOSED_ON_REDIS_ERROR", True)
        with pytest.raises(HTTPException) as exc_info:
            await is_jti_blacklisted("some-jti")
        assert exc_info.value.status_code == 503
        monkeypatch.setattr(get_settings(), "AUTH_FAIL_CLOSED_ON_REDIS_ERROR", False)

    # 3. Redis rate limiter should enforce max_requests and return 429 + Retry-After
    scope = f"test-rl-{uuid.uuid4().hex[:8]}"
    redis_key = f"rl:{scope}:127.0.0.1"
    try:
        await enforce_rate_limit(
            scope=scope,
            client_ip="127.0.0.1",
            max_requests=2,
            window_seconds=30,
        )
        await enforce_rate_limit(
            scope=scope,
            client_ip="127.0.0.1",
            max_requests=2,
            window_seconds=30,
        )
        with pytest.raises(HTTPException) as rl_exc:
            await enforce_rate_limit(
                scope=scope,
                client_ip="127.0.0.1",
                max_requests=2,
                window_seconds=30,
            )
        assert rl_exc.value.status_code == 429
        assert rl_exc.value.headers is not None
        assert "Retry-After" in rl_exc.value.headers
    finally:
        await get_redis().delete(redis_key)
        await close_redis()


