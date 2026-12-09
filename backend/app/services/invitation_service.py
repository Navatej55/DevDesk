import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import hash_password
from app.models.organization import (
    InvitationStatus,
    Organization,
    OrganizationInvitation,
)
from app.models.user import User
from app.repositories.invitation_repository import InvitationRepository
from app.repositories.organization_repository import OrganizationRepository
from app.repositories.user_repository import UserRepository
from app.schemas.auth import TokenResponse
from app.schemas.invitation import (
    InvitationAcceptRegisterRequest,
    InvitationCreate,
    InvitationPreviewResponse,
    InvitationResponse,
    PendingUserInvitationResponse,
)
from app.schemas.organization import OrganizationResponse
from app.services.auth_service import AuthService


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_aware(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


class InvitationService:
    """Business logic for tokenized workspace invitations."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.settings = get_settings()
        self.inv_repo = InvitationRepository(db)
        self.org_repo = OrganizationRepository(db)
        self.user_repo = UserRepository(db)

    def _to_response(self, inv: OrganizationInvitation) -> InvitationResponse:
        base_url = self.settings.FRONTEND_BASE_URL.rstrip("/")
        return InvitationResponse(
            id=inv.id,
            organization_id=inv.organization_id,
            email=inv.email,
            role=inv.role,
            status=inv.status,
            token=inv.token,
            invite_url=f"{base_url}/invite/{inv.token}",
            expires_at=inv.expires_at,
            created_at=inv.created_at,
        )

    async def _require_pending_invitation(
        self, token: str
    ) -> tuple[OrganizationInvitation, Organization]:
        found = await self.inv_repo.get_by_token(token)
        if found is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Invitation not found.",
            )
        inv, org = found
        if inv.status != InvitationStatus.PENDING.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"This invitation has already been {inv.status}.",
            )
        if _ensure_aware(inv.expires_at) <= _utc_now():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This invitation has expired.",
            )
        return inv, org

    async def create_invitation(
        self,
        org_id: uuid.UUID,
        actor: User,
        payload: InvitationCreate,
    ) -> InvitationResponse:
        """Create a tokenized invitation link for a teammate's email."""
        org = await self.org_repo.get_by_id(org_id)
        if org is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Organization not found.",
            )

        normalized_email = payload.email.strip().lower()
        existing_user = await self.user_repo.get_by_email(normalized_email)
        if existing_user is not None:
            membership = await self.org_repo.get_membership(
                user_id=existing_user.id, organization_id=org_id
            )
            if membership is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="User is already a member of this workspace.",
                )

        existing_invite = await self.inv_repo.get_pending_by_org_and_email(
            organization_id=org_id, email=normalized_email
        )
        if existing_invite is not None:
            if _ensure_aware(existing_invite.expires_at) > _utc_now():
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A pending invitation already exists for this email.",
                )
            existing_invite.status = InvitationStatus.REVOKED.value

        invitation = await self.inv_repo.create(
            organization_id=org_id,
            email=normalized_email,
            role=payload.role,
            token=secrets.token_urlsafe(32),
            invited_by_id=actor.id,
            expires_at=_utc_now()
            + timedelta(days=self.settings.INVITATION_EXPIRE_DAYS),
        )
        await self.db.commit()
        await self.db.refresh(invitation)
        return self._to_response(invitation)

    async def list_invitations(
        self, org_id: uuid.UUID
    ) -> list[InvitationResponse]:
        """List workspace invitations."""
        org = await self.org_repo.get_by_id(org_id)
        if org is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Organization not found.",
            )
        invitations = await self.inv_repo.list_for_org(org_id)
        return [self._to_response(inv) for inv in invitations]

    async def revoke_invitation(
        self, org_id: uuid.UUID, invitation_id: uuid.UUID
    ) -> None:
        """Revoke a pending workspace invitation."""
        inv = await self.inv_repo.get_by_id(invitation_id, org_id)
        if inv is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Invitation not found.",
            )
        if inv.status != InvitationStatus.PENDING.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot revoke an invitation that is {inv.status}.",
            )
        inv.status = InvitationStatus.REVOKED.value
        await self.db.commit()

    async def get_preview(self, token: str) -> InvitationPreviewResponse:
        """Return public preview metadata for an invitation link."""
        found = await self.inv_repo.get_by_token(token)
        if found is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Invitation not found.",
            )
        inv, org = found
        existing_user = await self.user_repo.get_by_email(inv.email)
        return InvitationPreviewResponse(
            organization_name=org.name,
            organization_slug=org.slug,
            email=inv.email,
            role=inv.role,
            status=inv.status,
            is_expired=_ensure_aware(inv.expires_at) <= _utc_now(),
            expires_at=inv.expires_at,
            user_exists=existing_user is not None,
        )

    async def accept_with_new_account(
        self, token: str, payload: InvitationAcceptRegisterRequest
    ) -> tuple[TokenResponse, str]:
        """Register a new user and add them directly to the invited workspace."""
        inv, org = await self._require_pending_invitation(token)
        existing_user = await self.user_repo.get_by_email(inv.email)
        if existing_user is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists. Please sign in to accept the invitation.",
            )

        user = await self.user_repo.create(
            email=inv.email,
            hashed_password=hash_password(payload.password),
            full_name=payload.full_name,
        )
        await self.org_repo.add_member(
            organization_id=org.id,
            user_id=user.id,
            role=inv.role,
        )
        inv.status = InvitationStatus.ACCEPTED.value
        inv.accepted_at = _utc_now()
        auth_service = AuthService(self.db)
        token_response, raw_refresh = await auth_service.create_session_tokens(user)
        await self.db.commit()
        await self.db.refresh(user)
        token_response.user = await auth_service.build_user_response(user)
        return token_response, raw_refresh

    async def accept_as_authenticated_user(
        self, token: str, current_user: User
    ) -> OrganizationResponse:
        """Accept an invitation for an already signed-in user with matching email."""
        inv, org = await self._require_pending_invitation(token)
        if current_user.email.strip().lower() != inv.email.strip().lower():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"This invitation was sent to {inv.email}. Sign in with that email to accept.",
            )

        membership = await self.org_repo.get_membership(
            user_id=current_user.id, organization_id=org.id
        )
        if membership is None:
            membership = await self.org_repo.add_member(
                organization_id=org.id,
                user_id=current_user.id,
                role=inv.role,
            )

        inv.status = InvitationStatus.ACCEPTED.value
        inv.accepted_at = _utc_now()
        await self.db.commit()
        return OrganizationResponse(
            id=org.id,
            name=org.name,
            slug=org.slug,
            role=membership.role,
            created_at=org.created_at,
        )

    async def list_pending_for_user(
        self, current_user: User
    ) -> list[PendingUserInvitationResponse]:
        """List active pending workspace invitations addressed to the current user."""
        rows = await self.inv_repo.list_pending_for_email(
            current_user.email, _utc_now()
        )
        results: list[PendingUserInvitationResponse] = []
        for inv, org in rows:
            existing = await self.org_repo.get_membership(
                user_id=current_user.id, organization_id=org.id
            )
            if existing is not None:
                continue
            results.append(
                PendingUserInvitationResponse(
                    id=inv.id,
                    organization_id=org.id,
                    organization_name=org.name,
                    organization_slug=org.slug,
                    role=inv.role,
                    token=inv.token,
                    expires_at=inv.expires_at,
                    created_at=inv.created_at,
                )
            )
        return results

    async def decline_as_authenticated_user(
        self, token: str, current_user: User
    ) -> None:
        """Decline a pending invitation addressed to the authenticated user."""
        inv, _ = await self._require_pending_invitation(token)
        if current_user.email.strip().lower() != inv.email.strip().lower():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only decline invitations addressed to your email.",
            )
        inv.status = InvitationStatus.DECLINED.value
        await self.db.commit()
