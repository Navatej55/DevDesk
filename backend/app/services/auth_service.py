import uuid
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import HTTPException, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.redis import blacklist_jti
from app.core.security import (
    create_access_token,
    decode_access_token,
    generate_refresh_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.models.user import User
from app.repositories.organization_repository import OrganizationRepository
from app.repositories.refresh_token_repository import RefreshTokenRepository
from app.repositories.user_repository import UserRepository
from app.schemas.auth import (
    LoginRequest,
    OrganizationSummary,
    RegisterRequest,
    TokenResponse,
    UserResponse,
    UserUpdateRequest,
)
from app.services.organization_service import generate_unique_org_slug


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_aware(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def set_refresh_cookie(response: Response, raw_refresh_token: str) -> None:
    """Attach the HttpOnly refresh token cookie and a non-sensitive session hint cookie."""
    settings = get_settings()
    max_age = settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400
    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=raw_refresh_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        path=f"{settings.API_V1_PREFIX}/auth",
        max_age=max_age,
    )
    response.set_cookie(
        key=settings.SESSION_HINT_COOKIE_NAME,
        value="1",
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        path="/",
        max_age=max_age,
    )


def clear_refresh_cookie(response: Response) -> None:
    """Clear the HttpOnly refresh token cookie and session hint cookie."""
    settings = get_settings()
    response.delete_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        path=f"{settings.API_V1_PREFIX}/auth",
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
    )
    response.delete_cookie(
        key=settings.SESSION_HINT_COOKIE_NAME,
        path="/",
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
    )


class AuthService:
    """Business logic for authentication, token rotation, and profile updates."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.settings = get_settings()
        self.user_repo = UserRepository(db)
        self.org_repo = OrganizationRepository(db)
        self.refresh_repo = RefreshTokenRepository(db)

    async def build_user_response(self, user: User) -> UserResponse:
        """Build a UserResponse populated with the user's organization memberships."""
        org_rows = await self.org_repo.list_for_user(user.id)
        orgs = [
            OrganizationSummary(
                id=org.id,
                name=org.name,
                slug=org.slug,
                role=role,
            )
            for org, role in org_rows
        ]
        return UserResponse(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            is_active=user.is_active,
            organizations=orgs,
        )

    async def create_session_tokens(
        self, user: User, *, family_id: uuid.UUID | None = None
    ) -> tuple[TokenResponse, str]:
        """Issue an access token and persist a hashed refresh token."""
        raw_refresh = generate_refresh_token()
        await self.refresh_repo.create(
            user_id=user.id,
            family_id=family_id or uuid.uuid4(),
            token_hash=hash_token(raw_refresh),
            expires_at=_utc_now()
            + timedelta(days=self.settings.REFRESH_TOKEN_EXPIRE_DAYS),
        )
        access_token = create_access_token(subject=str(user.id))
        user_response = await self.build_user_response(user)
        return TokenResponse(access_token=access_token, user=user_response), raw_refresh

    async def register(self, payload: RegisterRequest) -> tuple[TokenResponse, str]:
        """Register a user, create their initial workspace, and start a session."""
        existing = await self.user_repo.get_by_email(payload.email)
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists.",
            )

        user = await self.user_repo.create(
            email=payload.email,
            hashed_password=hash_password(payload.password),
            full_name=payload.full_name,
        )
        slug = await generate_unique_org_slug(
            self.org_repo, payload.organization_name
        )
        await self.org_repo.create_with_owner(
            name=payload.organization_name,
            slug=slug,
            owner_id=user.id,
        )
        token_response, raw_refresh = await self.create_session_tokens(user)
        await self.db.commit()
        await self.db.refresh(user)
        token_response.user = await self.build_user_response(user)
        return token_response, raw_refresh

    async def login(self, payload: LoginRequest) -> tuple[TokenResponse, str]:
        """Authenticate a user and start a refreshable session."""
        user = await self.user_repo.get_by_email(payload.email)
        if user is None or not verify_password(
            payload.password, user.hashed_password
        ):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password.",
            )

        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This account is inactive.",
            )

        token_response, raw_refresh = await self.create_session_tokens(user)
        await self.db.commit()
        return token_response, raw_refresh

    async def refresh_session(
        self, raw_refresh_token: str | None
    ) -> tuple[TokenResponse, str]:
        """Rotate a refresh token and issue a fresh short-lived access token."""
        if not raw_refresh_token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Refresh token missing.",
            )

        record = await self.refresh_repo.get_by_hash(
            hash_token(raw_refresh_token),
            for_update=True,
        )
        if record is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid refresh token.",
            )

        now = _utc_now()
        if record.revoked_at is not None:
            # Reuse detected: revoke the entire session family
            await self.refresh_repo.revoke_family(record.family_id, now)
            await self.db.commit()
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Refresh token reuse detected. Please sign in again.",
            )

        if _ensure_aware(record.expires_at) <= now:
            await self.refresh_repo.revoke(record, now)
            await self.db.commit()
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Refresh token expired. Please sign in again.",
            )

        user = await self.user_repo.get_by_id(record.user_id)
        if user is None or not user.is_active:
            await self.refresh_repo.revoke(record, now)
            await self.db.commit()
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found or inactive.",
            )

        await self.refresh_repo.revoke(record, now)
        token_response, next_raw_refresh = await self.create_session_tokens(
            user, family_id=record.family_id
        )
        await self.db.commit()
        return token_response, next_raw_refresh

    async def logout(
        self,
        *,
        raw_refresh_token: str | None,
        bearer_access_token: str | None,
    ) -> None:
        """Revoke the refresh token in PostgreSQL and blacklist the access jti in Redis."""
        if raw_refresh_token:
            record = await self.refresh_repo.get_by_hash(
                hash_token(raw_refresh_token)
            )
            if record is not None and record.revoked_at is None:
                await self.refresh_repo.revoke(record, _utc_now())
                await self.db.commit()

        if bearer_access_token:
            try:
                payload = decode_access_token(bearer_access_token)
                jti = payload.get("jti")
                exp = payload.get("exp")
                if jti and exp:
                    ttl = int(exp) - int(_utc_now().timestamp())
                    await blacklist_jti(str(jti), ttl)
            except jwt.PyJWTError:
                pass

    async def update_profile(
        self, user: User, payload: UserUpdateRequest
    ) -> UserResponse:
        """Update the authenticated user's profile fields."""
        await self.user_repo.update_full_name(user, payload.full_name)
        await self.db.commit()
        await self.db.refresh(user)
        return await self.build_user_response(user)
