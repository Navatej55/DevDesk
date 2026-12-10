import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_org_membership, require_org_roles
from app.db.session import get_db
from app.models.organization import Membership, MembershipRole
from app.schemas.project import ProjectCreate, ProjectResponse, ProjectUpdate
from app.services.project_service import ProjectService

router = APIRouter(prefix="/orgs/{org_id}/projects", tags=["Projects"])


@router.get("", response_model=list[ProjectResponse])
async def list_projects(
    org_id: uuid.UUID,
    _: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[ProjectResponse]:
    """List all projects in an organization with issue statistics."""
    return await ProjectService(db).list_projects(org_id)


@router.post(
    "",
    response_model=ProjectResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_project(
    org_id: uuid.UUID,
    payload: ProjectCreate,
    _: Annotated[
        Membership,
        Depends(require_org_roles(MembershipRole.OWNER, MembershipRole.ADMIN)),
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ProjectResponse:
    """Create a new project (owner or admin only)."""
    return await ProjectService(db).create_project(org_id, payload)


@router.get("/{project_id}", response_model=ProjectResponse)
async def get_project(
    org_id: uuid.UUID,
    project_id: uuid.UUID,
    _: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ProjectResponse:
    """Fetch a single project inside an organization."""
    return await ProjectService(db).get_project(org_id, project_id)


@router.patch("/{project_id}", response_model=ProjectResponse)
async def update_project(
    org_id: uuid.UUID,
    project_id: uuid.UUID,
    payload: ProjectUpdate,
    _: Annotated[
        Membership,
        Depends(require_org_roles(MembershipRole.OWNER, MembershipRole.ADMIN)),
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ProjectResponse:
    """Update a project's name or description (owner or admin only)."""
    return await ProjectService(db).update_project(org_id, project_id, payload)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(
    org_id: uuid.UUID,
    project_id: uuid.UUID,
    _: Annotated[
        Membership,
        Depends(require_org_roles(MembershipRole.OWNER, MembershipRole.ADMIN)),
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Delete an empty project (owner or admin only; fails if issues exist)."""
    await ProjectService(db).delete_project(org_id, project_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
