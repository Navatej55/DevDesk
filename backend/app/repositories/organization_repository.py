import uuid

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import utc_now
from app.models.document import Document, DocumentChunk, StorageCleanupRecord
from app.models.issue import Comment, Issue
from app.models.organization import (
    Membership,
    MembershipRole,
    Organization,
    OrganizationInvitation,
)
from app.models.project import Project
from app.models.user import User


class OrganizationRepository:
    """Data access methods for Organization and Membership entities."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get_by_id(self, org_id: uuid.UUID) -> Organization | None:
        """Fetch an organization by UUID."""
        result = await self.db.execute(
            select(Organization).where(Organization.id == org_id)
        )
        return result.scalar_one_or_none()

    async def get_by_slug(self, slug: str) -> Organization | None:
        """Fetch an organization by slug."""
        result = await self.db.execute(
            select(Organization).where(Organization.slug == slug)
        )
        return result.scalar_one_or_none()

    async def get_membership(
        self, *, user_id: uuid.UUID, organization_id: uuid.UUID
    ) -> Membership | None:
        """Fetch a user's membership in a specific organization."""
        result = await self.db.execute(
            select(Membership).where(
                Membership.user_id == user_id,
                Membership.organization_id == organization_id,
            )
        )
        return result.scalar_one_or_none()

    async def count_owners(self, organization_id: uuid.UUID) -> int:
        """Count how many owners an organization currently has."""
        result = await self.db.execute(
            select(func.count(Membership.id)).where(
                Membership.organization_id == organization_id,
                Membership.role == MembershipRole.OWNER.value,
            )
        )
        return int(result.scalar_one() or 0)

    async def list_for_user(
        self, user_id: uuid.UUID
    ) -> list[tuple[Organization, str]]:
        """Return all organizations a user belongs to along with their role."""
        result = await self.db.execute(
            select(Organization, Membership.role)
            .join(Membership, Membership.organization_id == Organization.id)
            .where(Membership.user_id == user_id)
            .order_by(Organization.created_at.asc())
        )
        return list(result.all())

    async def list_members(
        self, organization_id: uuid.UUID
    ) -> list[tuple[User, Membership]]:
        """Return all users and their membership records for an organization."""
        result = await self.db.execute(
            select(User, Membership)
            .join(Membership, Membership.user_id == User.id)
            .where(Membership.organization_id == organization_id)
            .order_by(Membership.created_at.asc())
        )
        return list(result.all())

    async def create_with_owner(
        self, *, name: str, slug: str, owner_id: uuid.UUID
    ) -> tuple[Organization, Membership]:
        """Create an organization and assign the creator as owner."""
        org = Organization(name=name.strip(), slug=slug)
        self.db.add(org)
        await self.db.flush()

        membership = Membership(
            user_id=owner_id,
            organization_id=org.id,
            role=MembershipRole.OWNER.value,
        )
        self.db.add(membership)
        await self.db.flush()
        return org, membership

    async def add_member(
        self, *, organization_id: uuid.UUID, user_id: uuid.UUID, role: str
    ) -> Membership:
        """Add a user membership to an organization."""
        membership = Membership(
            user_id=user_id,
            organization_id=organization_id,
            role=role,
        )
        self.db.add(membership)
        await self.db.flush()
        return membership

    async def update_name(self, org: Organization, name: str) -> Organization:
        """Update an organization's display name."""
        org.name = name.strip()
        await self.db.flush()
        return org

    async def delete(self, org: Organization) -> None:
        """Delete an organization and all tenant records in dependency order."""
        org_id = org.id
        # Clean up leaf -> parent order so RESTRICT FKs (e.g., issues.project_id) never conflict.
        # Record document S3 object keys for durable cleanup before deleting DB rows.
        doc_keys = (
            await self.db.execute(
                select(Document.file_key).where(Document.organization_id == org_id)
            )
        ).scalars().all()
        now = utc_now()
        for key in doc_keys:
            await self.db.execute(
                pg_insert(StorageCleanupRecord)
                .values(
                    id=uuid.uuid4(),
                    organization_id=org_id,
                    file_key=key,
                    reason="org_deleted",
                    attempts=0,
                    next_retry_at=now,
                )
                .on_conflict_do_nothing(index_elements=[StorageCleanupRecord.file_key])
            )
        await self.db.execute(delete(Comment).where(Comment.organization_id == org_id))
        await self.db.execute(delete(Issue).where(Issue.organization_id == org_id))
        await self.db.execute(
            delete(DocumentChunk).where(DocumentChunk.organization_id == org_id)
        )
        await self.db.execute(delete(Document).where(Document.organization_id == org_id))
        await self.db.execute(delete(Project).where(Project.organization_id == org_id))
        await self.db.execute(
            delete(OrganizationInvitation).where(
                OrganizationInvitation.organization_id == org_id
            )
        )
        await self.db.execute(
            delete(Membership).where(Membership.organization_id == org_id)
        )
        await self.db.execute(delete(Organization).where(Organization.id == org_id))
        await self.db.flush()

    async def delete_membership(self, membership: Membership) -> None:
        """Remove a membership from an organization."""
        await self.db.delete(membership)
        await self.db.flush()
