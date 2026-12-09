import re
import secrets
import uuid

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.organization import Membership, MembershipRole, Organization
from app.models.user import User
from app.repositories.organization_repository import OrganizationRepository
from app.repositories.user_repository import UserRepository
from app.schemas.organization import (
    MemberAddRequest,
    MemberResponse,
    MemberRoleUpdate,
    OrganizationCreate,
    OrganizationResponse,
    OrganizationUpdate,
)


def _slugify(name: str) -> str:
    """Convert an organization name into a URL-safe lowercase slug."""
    slug = re.sub(r"[^a-z0-9]+", "-", name.strip().lower()).strip("-")
    return slug or "workspace"


async def generate_unique_org_slug(
    org_repo: OrganizationRepository, name: str
) -> str:
    """Generate a unique organization slug, appending a short suffix on collision."""
    base_slug = _slugify(name)[:80]
    candidate = base_slug
    while await org_repo.get_by_slug(candidate) is not None:
        candidate = f"{base_slug}-{secrets.token_hex(3)}"
    return candidate


class OrganizationService:
    """Business logic for organization workspaces and memberships."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.org_repo = OrganizationRepository(db)
        self.user_repo = UserRepository(db)

    async def _require_org(self, org_id: uuid.UUID) -> Organization:
        org = await self.org_repo.get_by_id(org_id)
        if org is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Organization not found.",
            )
        return org

    async def list_user_organizations(
        self, user: User
    ) -> list[OrganizationResponse]:
        """List all organizations the authenticated user belongs to."""
        rows = await self.org_repo.list_for_user(user.id)
        return [
            OrganizationResponse(
                id=org.id,
                name=org.name,
                slug=org.slug,
                role=role,
                created_at=org.created_at,
            )
            for org, role in rows
        ]

    async def get_organization(
        self, org_id: uuid.UUID, membership: Membership
    ) -> OrganizationResponse:
        """Fetch a single organization for an authorized member."""
        org = await self._require_org(org_id)
        return OrganizationResponse(
            id=org.id,
            name=org.name,
            slug=org.slug,
            role=membership.role,
            created_at=org.created_at,
        )

    async def create_organization(
        self, user: User, payload: OrganizationCreate
    ) -> OrganizationResponse:
        """Create a new organization workspace owned by the current user."""
        slug = await generate_unique_org_slug(self.org_repo, payload.name)
        org, membership = await self.org_repo.create_with_owner(
            name=payload.name,
            slug=slug,
            owner_id=user.id,
        )
        await self.db.commit()
        await self.db.refresh(org)
        return OrganizationResponse(
            id=org.id,
            name=org.name,
            slug=org.slug,
            role=membership.role,
            created_at=org.created_at,
        )

    async def update_organization(
        self,
        org_id: uuid.UUID,
        membership: Membership,
        payload: OrganizationUpdate,
    ) -> OrganizationResponse:
        """Update an organization's display name."""
        org = await self._require_org(org_id)
        await self.org_repo.update_name(org, payload.name)
        await self.db.commit()
        await self.db.refresh(org)
        return OrganizationResponse(
            id=org.id,
            name=org.name,
            slug=org.slug,
            role=membership.role,
            created_at=org.created_at,
        )

    async def delete_organization(self, org_id: uuid.UUID) -> None:
        """Delete an organization and cascade its tenant data."""
        org = await self._require_org(org_id)
        await self.org_repo.delete(org)
        await self.db.commit()

    async def list_members(self, org_id: uuid.UUID) -> list[MemberResponse]:
        """List all members of an organization."""
        await self._require_org(org_id)
        rows = await self.org_repo.list_members(org_id)
        return [
            MemberResponse(
                user_id=user.id,
                email=user.email,
                full_name=user.full_name,
                role=membership.role,
                joined_at=membership.created_at,
            )
            for user, membership in rows
        ]

    async def add_member(
        self, org_id: uuid.UUID, payload: MemberAddRequest
    ) -> MemberResponse:
        """Add an existing registered user to an organization by email."""
        await self._require_org(org_id)
        user = await self.user_repo.get_by_email(payload.email)
        if user is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No registered user found with that email.",
            )

        existing = await self.org_repo.get_membership(
            user_id=user.id, organization_id=org_id
        )
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="User is already a member of this organization.",
            )

        membership = await self.org_repo.add_member(
            organization_id=org_id,
            user_id=user.id,
            role=payload.role,
        )
        await self.db.commit()
        await self.db.refresh(membership)
        return MemberResponse(
            user_id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=membership.role,
            joined_at=membership.created_at,
        )

    async def update_member_role(
        self,
        org_id: uuid.UUID,
        target_user_id: uuid.UUID,
        payload: MemberRoleUpdate,
    ) -> MemberResponse:
        """Update a member's role, guarding against demoting the sole owner."""
        await self._require_org(org_id)
        target_membership = await self.org_repo.get_membership(
            user_id=target_user_id, organization_id=org_id
        )
        target_user = await self.user_repo.get_by_id(target_user_id)
        if target_membership is None or target_user is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Organization member not found.",
            )

        if (
            target_membership.role == MembershipRole.OWNER.value
            and payload.role != MembershipRole.OWNER.value
            and await self.org_repo.count_owners(org_id) <= 1
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot demote the sole owner of the organization.",
            )

        target_membership.role = payload.role
        await self.db.commit()
        await self.db.refresh(target_membership)
        return MemberResponse(
            user_id=target_user.id,
            email=target_user.email,
            full_name=target_user.full_name,
            role=target_membership.role,
            joined_at=target_membership.created_at,
        )

    async def remove_member(
        self,
        org_id: uuid.UUID,
        actor_user: User,
        actor_membership: Membership,
        target_user_id: uuid.UUID,
    ) -> None:
        """Remove a member (or leave workspace) while protecting the sole owner."""
        await self._require_org(org_id)
        target_membership = await self.org_repo.get_membership(
            user_id=target_user_id, organization_id=org_id
        )
        if target_membership is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Organization member not found.",
            )

        is_self = actor_user.id == target_user_id
        is_admin_or_owner = actor_membership.role in {
            MembershipRole.OWNER.value,
            MembershipRole.ADMIN.value,
        }
        if not is_self and not is_admin_or_owner:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only owners or admins can remove other members.",
            )

        if (
            target_membership.role == MembershipRole.OWNER.value
            and actor_membership.role != MembershipRole.OWNER.value
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only an owner can remove another owner.",
            )

        if (
            target_membership.role == MembershipRole.OWNER.value
            and await self.org_repo.count_owners(org_id) <= 1
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot remove the sole owner. Delete the workspace or assign another owner first.",
            )

        await self.org_repo.delete_membership(target_membership)
        await self.db.commit()
