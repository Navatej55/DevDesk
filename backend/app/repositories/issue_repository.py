import uuid
from typing import Any

from sqlalchemy import case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.models.issue import (
    Comment,
    Issue,
    IssuePriority,
    IssueStatus,
    IssueType,
)

PRIORITY_RANK = case(
    (Issue.priority == IssuePriority.LOW.value, 1),
    (Issue.priority == IssuePriority.MEDIUM.value, 2),
    (Issue.priority == IssuePriority.HIGH.value, 3),
    (Issue.priority == IssuePriority.URGENT.value, 4),
    else_=0,
)

STATUS_RANK = case(
    (Issue.status == IssueStatus.TODO.value, 1),
    (Issue.status == IssueStatus.IN_PROGRESS.value, 2),
    (Issue.status == IssueStatus.IN_REVIEW.value, 3),
    (Issue.status == IssueStatus.DONE.value, 4),
    else_=0,
)

ALLOWED_SORT_COLUMNS: dict[str, Any] = {
    "created_at": Issue.created_at,
    "updated_at": Issue.updated_at,
    "issue_number": Issue.issue_number,
    "priority": PRIORITY_RANK,
    "status": STATUS_RANK,
    "title": Issue.title,
}


class IssueRepository:
    """Data access methods for organization-scoped Issue entities."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    @staticmethod
    def _comment_count_subquery():
        return (
            select(func.count(Comment.id))
            .where(Comment.issue_id == Issue.id)
            .correlate(Issue)
            .scalar_subquery()
        )

    async def get_next_issue_number(
        self, project_id: uuid.UUID, organization_id: uuid.UUID
    ) -> int:
        """Calculate MAX(issue_number) + 1 inside an active locked transaction."""
        result = await self.db.execute(
            select(func.coalesce(func.max(Issue.issue_number), 0) + 1).where(
                Issue.project_id == project_id,
                Issue.organization_id == organization_id,
            )
        )
        return int(result.scalar_one())

    async def create(
        self,
        *,
        project_id: uuid.UUID,
        organization_id: uuid.UUID,
        issue_number: int,
        title: str,
        description: str | None,
        issue_type: str,
        status: str,
        priority: str,
        reporter_id: uuid.UUID,
        assignee_id: uuid.UUID | None,
    ) -> Issue:
        """Insert and flush a new issue inside the active transaction."""
        issue = Issue(
            project_id=project_id,
            organization_id=organization_id,
            issue_number=issue_number,
            title=title,
            description=description,
            type=issue_type,
            status=status,
            priority=priority,
            reporter_id=reporter_id,
            assignee_id=assignee_id,
        )
        self.db.add(issue)
        await self.db.flush()
        return issue

    async def get_by_id(
        self, issue_id: uuid.UUID, organization_id: uuid.UUID
    ) -> Issue | None:
        """Fetch an issue record scoped to an organization."""
        result = await self.db.execute(
            select(Issue).where(
                Issue.id == issue_id,
                Issue.organization_id == organization_id,
            )
        )
        return result.scalar_one_or_none()

    async def get_with_details(
        self, issue_id: uuid.UUID, organization_id: uuid.UUID
    ) -> tuple[Issue, int] | None:
        """Fetch an issue with eager-loaded project/users and DB comment count."""
        comment_count_col = self._comment_count_subquery().label("comment_count")
        stmt = (
            select(Issue, comment_count_col)
            .options(
                joinedload(Issue.project),
                joinedload(Issue.reporter),
                joinedload(Issue.assignee),
            )
            .where(
                Issue.id == issue_id,
                Issue.organization_id == organization_id,
            )
        )
        result = await self.db.execute(stmt)
        row = result.first()
        if row is None:
            return None
        return row[0], int(row[1] or 0)

    async def list_filtered(
        self,
        *,
        organization_id: uuid.UUID,
        project_id: uuid.UUID | None = None,
        status: IssueStatus | None = None,
        priority: IssuePriority | None = None,
        issue_type: IssueType | None = None,
        assignee_id: uuid.UUID | None = None,
        q: str | None = None,
        limit: int = 20,
        offset: int = 0,
        sort_by: str = "created_at",
        sort_order: str = "desc",
    ) -> tuple[list[tuple[Issue, int]], int]:
        """List organization issues with filtering, sorting, pagination, and zero N+1."""
        conditions = [Issue.organization_id == organization_id]

        if project_id is not None:
            conditions.append(Issue.project_id == project_id)
        if status is not None:
            conditions.append(Issue.status == status.value)
        if priority is not None:
            conditions.append(Issue.priority == priority.value)
        if issue_type is not None:
            conditions.append(Issue.type == issue_type.value)
        if assignee_id is not None:
            conditions.append(Issue.assignee_id == assignee_id)
        if q:
            pattern = f"%{q.strip()}%"
            conditions.append(
                or_(
                    Issue.title.ilike(pattern),
                    Issue.description.ilike(pattern),
                )
            )

        count_stmt = select(func.count(Issue.id)).where(*conditions)
        total = int((await self.db.execute(count_stmt)).scalar_one() or 0)

        sort_expr = ALLOWED_SORT_COLUMNS.get(sort_by, Issue.created_at)
        order_clause = sort_expr.asc() if sort_order == "asc" else sort_expr.desc()

        comment_count_col = self._comment_count_subquery().label("comment_count")
        items_stmt = (
            select(Issue, comment_count_col)
            .options(
                joinedload(Issue.project),
                joinedload(Issue.reporter),
                joinedload(Issue.assignee),
            )
            .where(*conditions)
            .order_by(order_clause, Issue.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        rows = (await self.db.execute(items_stmt)).all()
        return [(row[0], int(row[1] or 0)) for row in rows], total

    async def get_workspace_counts(
        self, organization_id: uuid.UUID, user_id: uuid.UUID
    ) -> tuple[int, int, int]:
        """Compute total, open, and user-assigned open issues in one SQL query."""
        stmt = select(
            func.count(Issue.id),
            func.coalesce(
                func.sum(
                    case(
                        (Issue.status != IssueStatus.DONE.value, 1),
                        else_=0,
                    )
                ),
                0,
            ),
            func.coalesce(
                func.sum(
                    case(
                        (
                            (Issue.status != IssueStatus.DONE.value)
                            & (Issue.assignee_id == user_id),
                            1,
                        ),
                        else_=0,
                    )
                ),
                0,
            ),
        ).where(Issue.organization_id == organization_id)
        row = (await self.db.execute(stmt)).one()
        return int(row[0] or 0), int(row[1] or 0), int(row[2] or 0)

    async def delete(self, issue: Issue) -> None:
        """Delete an issue record."""
        await self.db.delete(issue)
        await self.db.flush()
