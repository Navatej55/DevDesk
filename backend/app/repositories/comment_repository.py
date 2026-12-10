import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.models.issue import Comment


class CommentRepository:
    """Data access methods for organization-scoped Comment entities."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get_by_id(
        self, comment_id: uuid.UUID, organization_id: uuid.UUID
    ) -> Comment | None:
        """Fetch a comment scoped to an organization with author eager-loaded."""
        result = await self.db.execute(
            select(Comment)
            .options(joinedload(Comment.author))
            .where(
                Comment.id == comment_id,
                Comment.organization_id == organization_id,
            )
        )
        return result.scalar_one_or_none()

    async def list_for_issue(
        self,
        *,
        issue_id: uuid.UUID,
        organization_id: uuid.UUID,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[Comment], int]:
        """List comments for an issue in chronological order with author eager-loaded."""
        count_stmt = select(func.count(Comment.id)).where(
            Comment.issue_id == issue_id,
            Comment.organization_id == organization_id,
        )
        total = int((await self.db.execute(count_stmt)).scalar_one() or 0)

        items_stmt = (
            select(Comment)
            .options(joinedload(Comment.author))
            .where(
                Comment.issue_id == issue_id,
                Comment.organization_id == organization_id,
            )
            .order_by(Comment.created_at.asc())
            .limit(limit)
            .offset(offset)
        )
        comments = list((await self.db.execute(items_stmt)).scalars().all())
        return comments, total

    async def create(
        self,
        *,
        issue_id: uuid.UUID,
        organization_id: uuid.UUID,
        author_id: uuid.UUID,
        body: str,
    ) -> Comment:
        """Insert and flush a new comment."""
        comment = Comment(
            issue_id=issue_id,
            organization_id=organization_id,
            author_id=author_id,
            body=body,
        )
        self.db.add(comment)
        await self.db.flush()
        return comment

    async def delete(self, comment: Comment) -> None:
        """Delete a comment record."""
        await self.db.delete(comment)
        await self.db.flush()
