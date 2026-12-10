import uuid

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.project import Project
from app.repositories.project_repository import ProjectRepository
from app.schemas.project import ProjectCreate, ProjectResponse, ProjectUpdate


class ProjectService:
    """Business logic for organization-scoped software projects."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.project_repo = ProjectRepository(db)

    @staticmethod
    def _to_response(
        project: Project, issue_count: int = 0, open_issue_count: int = 0
    ) -> ProjectResponse:
        return ProjectResponse(
            id=project.id,
            organization_id=project.organization_id,
            name=project.name,
            key=project.key,
            description=project.description,
            issue_count=issue_count,
            open_issue_count=open_issue_count,
            created_at=project.created_at,
            updated_at=project.updated_at,
        )

    async def list_projects(self, org_id: uuid.UUID) -> list[ProjectResponse]:
        """List all projects in an organization with issue statistics."""
        rows = await self.project_repo.list_with_counts(org_id)
        return [
            self._to_response(project, total, open_count)
            for project, total, open_count in rows
        ]

    async def get_project(
        self, org_id: uuid.UUID, project_id: uuid.UUID
    ) -> ProjectResponse:
        """Fetch a single project inside an organization."""
        row = await self.project_repo.get_with_counts(project_id, org_id)
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Project not found.",
            )
        project, total, open_count = row
        return self._to_response(project, total, open_count)

    async def create_project(
        self, org_id: uuid.UUID, payload: ProjectCreate
    ) -> ProjectResponse:
        """Create a project with a unique uppercase key inside the organization."""
        existing = await self.project_repo.get_by_key(org_id, payload.key)
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"A project with key '{payload.key}' already exists in this organization.",
            )

        try:
            project = await self.project_repo.create(
                organization_id=org_id,
                name=payload.name,
                key=payload.key,
                description=payload.description,
            )
            await self.db.commit()
            await self.db.refresh(project)
        except IntegrityError:
            await self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"A project with key '{payload.key}' already exists in this organization.",
            )

        return self._to_response(project, issue_count=0, open_issue_count=0)

    async def update_project(
        self,
        org_id: uuid.UUID,
        project_id: uuid.UUID,
        payload: ProjectUpdate,
    ) -> ProjectResponse:
        """Update mutable project metadata (name and description)."""
        project = await self.project_repo.get_by_id(project_id, org_id)
        if project is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Project not found.",
            )

        fields = payload.model_fields_set
        if "name" in fields:
            if payload.name is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Project name cannot be null.",
                )
            project.name = payload.name
        if "description" in fields:
            project.description = payload.description

        await self.db.commit()
        row = await self.project_repo.get_with_counts(project_id, org_id)
        assert row is not None
        updated_project, total, open_count = row
        return self._to_response(updated_project, total, open_count)

    async def delete_project(
        self, org_id: uuid.UUID, project_id: uuid.UUID
    ) -> None:
        """Delete an empty project; block deletion when issues exist."""
        project = await self.project_repo.get_by_id(project_id, org_id)
        if project is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Project not found.",
            )

        issue_count = await self.project_repo.count_issues(project_id, org_id)
        if issue_count > 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Cannot delete project '{project.key}' because it still contains "
                    f"{issue_count} issue(s). Delete or resolve those issues first."
                ),
            )

        try:
            await self.project_repo.delete(project)
            await self.db.commit()
        except IntegrityError:
            await self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Cannot delete project '{project.key}' while issues exist.",
            )
