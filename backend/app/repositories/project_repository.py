import uuid

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.issue import Issue, IssueStatus
from app.models.project import Project


class ProjectRepository:
    """Data access methods for organization-scoped Project entities."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get_by_id(
        self, project_id: uuid.UUID, organization_id: uuid.UUID
    ) -> Project | None:
        """Fetch a project scoped to an organization."""
        result = await self.db.execute(
            select(Project).where(
                Project.id == project_id,
                Project.organization_id == organization_id,
            )
        )
        return result.scalar_one_or_none()

    async def get_by_id_for_update(
        self, project_id: uuid.UUID, organization_id: uuid.UUID
    ) -> Project | None:
        """Acquire a row-level FOR UPDATE lock on a project within a transaction."""
        result = await self.db.execute(
            select(Project)
            .where(
                Project.id == project_id,
                Project.organization_id == organization_id,
            )
            .with_for_update()
        )
        return result.scalar_one_or_none()

    async def get_by_key(
        self, organization_id: uuid.UUID, key: str
    ) -> Project | None:
        """Fetch a project by normalized uppercase key within an organization."""
        result = await self.db.execute(
            select(Project).where(
                Project.organization_id == organization_id,
                Project.key == key,
            )
        )
        return result.scalar_one_or_none()

    async def list_with_counts(
        self, organization_id: uuid.UUID
    ) -> list[tuple[Project, int, int]]:
        """List projects in an organization with DB-aggregated issue counts."""
        total_col = func.count(Issue.id).label("issue_count")
        open_col = func.coalesce(
            func.sum(
                case(
                    (Issue.status != IssueStatus.DONE.value, 1),
                    else_=0,
                )
            ),
            0,
        ).label("open_issue_count")

        stmt = (
            select(Project, total_col, open_col)
            .outerjoin(
                Issue,
                (Issue.project_id == Project.id)
                & (Issue.organization_id == organization_id),
            )
            .where(Project.organization_id == organization_id)
            .group_by(Project.id)
            .order_by(Project.created_at.desc())
        )
        result = await self.db.execute(stmt)
        return [
            (row[0], int(row[1] or 0), int(row[2] or 0))
            for row in result.all()
        ]

    async def get_with_counts(
        self, project_id: uuid.UUID, organization_id: uuid.UUID
    ) -> tuple[Project, int, int] | None:
        """Fetch a single project with DB-aggregated issue counts."""
        total_col = func.count(Issue.id).label("issue_count")
        open_col = func.coalesce(
            func.sum(
                case(
                    (Issue.status != IssueStatus.DONE.value, 1),
                    else_=0,
                )
            ),
            0,
        ).label("open_issue_count")

        stmt = (
            select(Project, total_col, open_col)
            .outerjoin(
                Issue,
                (Issue.project_id == Project.id)
                & (Issue.organization_id == organization_id),
            )
            .where(
                Project.id == project_id,
                Project.organization_id == organization_id,
            )
            .group_by(Project.id)
        )
        result = await self.db.execute(stmt)
        row = result.first()
        if row is None:
            return None
        return row[0], int(row[1] or 0), int(row[2] or 0)

    async def count_issues(
        self, project_id: uuid.UUID, organization_id: uuid.UUID
    ) -> int:
        """Count issues belonging to a project."""
        result = await self.db.execute(
            select(func.count(Issue.id)).where(
                Issue.project_id == project_id,
                Issue.organization_id == organization_id,
            )
        )
        return int(result.scalar_one() or 0)

    async def create(
        self,
        *,
        organization_id: uuid.UUID,
        name: str,
        key: str,
        description: str | None,
    ) -> Project:
        """Create and flush a new project record."""
        project = Project(
            organization_id=organization_id,
            name=name,
            key=key,
            description=description,
        )
        self.db.add(project)
        await self.db.flush()
        return project

    async def delete(self, project: Project) -> None:
        """Delete a project record."""
        await self.db.delete(project)
        await self.db.flush()
