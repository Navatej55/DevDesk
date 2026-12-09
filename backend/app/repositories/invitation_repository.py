import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.organization import (
    InvitationStatus,
    Organization,
    OrganizationInvitation,
)


class InvitationRepository:
    """Data access methods for OrganizationInvitation records."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get_by_id(
        self, invitation_id: uuid.UUID, organization_id: uuid.UUID
    ) -> OrganizationInvitation | None:
        """Fetch an invitation scoped to an organization."""
        result = await self.db.execute(
            select(OrganizationInvitation).where(
                OrganizationInvitation.id == invitation_id,
                OrganizationInvitation.organization_id == organization_id,
            )
        )
        return result.scalar_one_or_none()

    async def get_by_token(
        self, token: str
    ) -> tuple[OrganizationInvitation, Organization] | None:
        """Fetch an invitation and its parent organization by token."""
        result = await self.db.execute(
            select(OrganizationInvitation, Organization)
            .join(
                Organization,
                Organization.id == OrganizationInvitation.organization_id,
            )
            .where(OrganizationInvitation.token == token)
        )
        row = result.first()
        return (row[0], row[1]) if row else None

    async def get_pending_by_org_and_email(
        self, *, organization_id: uuid.UUID, email: str
    ) -> OrganizationInvitation | None:
        """Fetch an active pending invitation for an email in an organization."""
        normalized = email.strip().lower()
        result = await self.db.execute(
            select(OrganizationInvitation).where(
                OrganizationInvitation.organization_id == organization_id,
                OrganizationInvitation.email == normalized,
                OrganizationInvitation.status == InvitationStatus.PENDING.value,
            )
        )
        return result.scalar_one_or_none()

    async def list_for_org(
        self, organization_id: uuid.UUID
    ) -> list[OrganizationInvitation]:
        """List invitations for an organization, newest first."""
        result = await self.db.execute(
            select(OrganizationInvitation)
            .where(OrganizationInvitation.organization_id == organization_id)
            .order_by(OrganizationInvitation.created_at.desc())
        )
        return list(result.scalars().all())

    async def list_pending_for_email(
        self, email: str, now: datetime
    ) -> list[tuple[OrganizationInvitation, Organization]]:
        """Return active, non-expired pending invitations for an email."""
        normalized = email.strip().lower()
        result = await self.db.execute(
            select(OrganizationInvitation, Organization)
            .join(
                Organization,
                Organization.id == OrganizationInvitation.organization_id,
            )
            .where(
                OrganizationInvitation.email == normalized,
                OrganizationInvitation.status == InvitationStatus.PENDING.value,
                OrganizationInvitation.expires_at > now,
            )
            .order_by(OrganizationInvitation.created_at.desc())
        )
        return list(result.all())

    async def create(
        self,
        *,
        organization_id: uuid.UUID,
        email: str,
        role: str,
        token: str,
        invited_by_id: uuid.UUID,
        expires_at: datetime,
    ) -> OrganizationInvitation:
        """Create and flush a new workspace invitation."""
        invitation = OrganizationInvitation(
            organization_id=organization_id,
            email=email.strip().lower(),
            role=role,
            token=token,
            invited_by_id=invited_by_id,
            expires_at=expires_at,
        )
        self.db.add(invitation)
        await self.db.flush()
        return invitation
