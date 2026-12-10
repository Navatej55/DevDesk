import uuid

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.issue import Comment
from app.models.organization import Membership, MembershipRole
from app.models.user import User
from app.repositories.comment_repository import CommentRepository
from app.repositories.issue_repository import IssueRepository
from app.schemas.comment import (
    CommentCreate,
    CommentListResponse,
    CommentResponse,
    CommentUpdate,
)
from app.schemas.issue import IssueUserSummary


class CommentService:
    """Business logic and RBAC for issue discussion comments."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.comment_repo = CommentRepository(db)
        self.issue_repo = IssueRepository(db)

    @staticmethod
    def _to_response(comment: Comment) -> CommentResponse:
        author = (
            IssueUserSummary(
                id=comment.author.id,
                full_name=comment.author.full_name,
                email=comment.author.email,
            )
            if comment.author is not None
            else None
        )
        return CommentResponse(
            id=comment.id,
            issue_id=comment.issue_id,
            organization_id=comment.organization_id,
            author=author,
            body=comment.body,
            created_at=comment.created_at,
            updated_at=comment.updated_at,
        )

    @staticmethod
    def _ensure_can_modify(
        comment: Comment, current_user: User, membership: Membership
    ) -> None:
        is_author = comment.author_id == current_user.id
        is_moderator = membership.role in {
            MembershipRole.OWNER.value,
            MembershipRole.ADMIN.value,
        }
        if not is_author and not is_moderator:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the comment author, workspace owner, or admin can modify this comment.",
            )

    async def list_comments(
        self,
        org_id: uuid.UUID,
        issue_id: uuid.UUID,
        limit: int = 50,
        offset: int = 0,
    ) -> CommentListResponse:
        """List paginated comments for an organization-scoped issue."""
        issue = await self.issue_repo.get_by_id(issue_id, org_id)
        if issue is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Issue not found.",
            )

        comments, total = await self.comment_repo.list_for_issue(
            issue_id=issue_id,
            organization_id=org_id,
            limit=limit,
            offset=offset,
        )
        return CommentListResponse(
            items=[self._to_response(c) for c in comments],
            total=total,
            limit=limit,
            offset=offset,
        )

    async def create_comment(
        self,
        org_id: uuid.UUID,
        issue_id: uuid.UUID,
        current_user: User,
        payload: CommentCreate,
    ) -> CommentResponse:
        """Add a comment to an organization-scoped issue."""
        issue = await self.issue_repo.get_by_id(issue_id, org_id)
        if issue is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Issue not found.",
            )

        comment = await self.comment_repo.create(
            issue_id=issue.id,
            organization_id=org_id,
            author_id=current_user.id,
            body=payload.body,
        )
        await self.db.commit()

        loaded = await self.comment_repo.get_by_id(comment.id, org_id)
        assert loaded is not None
        return self._to_response(loaded)

    async def update_comment(
        self,
        org_id: uuid.UUID,
        comment_id: uuid.UUID,
        current_user: User,
        membership: Membership,
        payload: CommentUpdate,
    ) -> CommentResponse:
        """Edit a comment if the user is its author or an org owner/admin."""
        comment = await self.comment_repo.get_by_id(comment_id, org_id)
        if comment is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Comment not found.",
            )

        self._ensure_can_modify(comment, current_user, membership)
        comment.body = payload.body
        await self.db.commit()

        reloaded = await self.comment_repo.get_by_id(comment.id, org_id)
        assert reloaded is not None
        return self._to_response(reloaded)

    async def delete_comment(
        self,
        org_id: uuid.UUID,
        comment_id: uuid.UUID,
        current_user: User,
        membership: Membership,
    ) -> None:
        """Delete a comment if the user is its author or an org owner/admin."""
        comment = await self.comment_repo.get_by_id(comment_id, org_id)
        if comment is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Comment not found.",
            )

        self._ensure_can_modify(comment, current_user, membership)
        await self.comment_repo.delete(comment)
        await self.db.commit()
