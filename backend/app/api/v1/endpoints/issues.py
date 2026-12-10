import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_org_membership, get_current_user
from app.db.session import get_db
from app.models.issue import IssuePriority, IssueStatus, IssueType
from app.models.organization import Membership
from app.models.user import User
from app.schemas.issue import (
    IssueCreate,
    IssueListResponse,
    IssueResponse,
    IssueSortField,
    IssueStatsResponse,
    IssueUpdate,
    SortOrder,
)
from app.services.issue_service import IssueService

router = APIRouter(prefix="/orgs/{org_id}", tags=["Issues"])


@router.get("/issues", response_model=IssueListResponse)
async def list_issues(
    org_id: uuid.UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    _: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
    project_id: uuid.UUID | None = None,
    status_filter: Annotated[IssueStatus | None, Query(alias="status")] = None,
    priority: IssuePriority | None = None,
    type_filter: Annotated[IssueType | None, Query(alias="type")] = None,
    assignee_id: str | None = None,
    q: Annotated[str | None, Query(max_length=200)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
    sort_by: IssueSortField = "created_at",
    sort_order: SortOrder = "desc",
) -> IssueListResponse:
    """List workspace issues with server-side filtering, sorting, and pagination."""
    return await IssueService(db).list_issues(
        org_id=org_id,
        current_user=current_user,
        project_id=project_id,
        status_filter=status_filter,
        priority_filter=priority,
        type_filter=type_filter,
        assignee_filter=assignee_id,
        q=q,
        limit=limit,
        offset=offset,
        sort_by=sort_by,
        sort_order=sort_order,
    )


@router.get("/issues/stats", response_model=IssueStatsResponse)
async def get_issue_stats(
    org_id: uuid.UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    _: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> IssueStatsResponse:
    """Return workspace-level issue counts for dashboard metrics."""
    return await IssueService(db).get_stats(org_id, current_user)


@router.post(
    "/projects/{project_id}/issues",
    response_model=IssueResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_issue(
    org_id: uuid.UUID,
    project_id: uuid.UUID,
    payload: IssueCreate,
    current_user: Annotated[User, Depends(get_current_user)],
    _: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> IssueResponse:
    """Create a new issue inside a project with transactional sequential numbering."""
    return await IssueService(db).create_issue(
        org_id, project_id, current_user, payload
    )


@router.get("/issues/{issue_id}", response_model=IssueResponse)
async def get_issue(
    org_id: uuid.UUID,
    issue_id: uuid.UUID,
    _: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> IssueResponse:
    """Fetch a single issue inside an organization."""
    return await IssueService(db).get_issue(org_id, issue_id)


@router.patch("/issues/{issue_id}", response_model=IssueResponse)
async def update_issue(
    org_id: uuid.UUID,
    issue_id: uuid.UUID,
    payload: IssueUpdate,
    _: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> IssueResponse:
    """Update an issue's fields (title, description, type, status, priority, assignee)."""
    return await IssueService(db).update_issue(org_id, issue_id, payload)


@router.delete("/issues/{issue_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_issue(
    org_id: uuid.UUID,
    issue_id: uuid.UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    membership: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Delete an issue (owner, admin, or the issue's reporter)."""
    await IssueService(db).delete_issue(
        org_id, issue_id, current_user, membership
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
