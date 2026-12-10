import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_org_membership, get_current_user
from app.db.session import get_db
from app.models.organization import Membership
from app.models.user import User
from app.schemas.comment import (
    CommentCreate,
    CommentListResponse,
    CommentResponse,
    CommentUpdate,
)
from app.services.comment_service import CommentService

router = APIRouter(prefix="/orgs/{org_id}", tags=["Comments"])


@router.get(
    "/issues/{issue_id}/comments",
    response_model=CommentListResponse,
)
async def list_comments(
    org_id: uuid.UUID,
    issue_id: uuid.UUID,
    _: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> CommentListResponse:
    """List paginated comments on an organization-scoped issue."""
    return await CommentService(db).list_comments(
        org_id, issue_id, limit=limit, offset=offset
    )


@router.post(
    "/issues/{issue_id}/comments",
    response_model=CommentResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_comment(
    org_id: uuid.UUID,
    issue_id: uuid.UUID,
    payload: CommentCreate,
    current_user: Annotated[User, Depends(get_current_user)],
    _: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CommentResponse:
    """Create a new comment on an organization-scoped issue."""
    return await CommentService(db).create_comment(
        org_id, issue_id, current_user, payload
    )


@router.patch("/comments/{comment_id}", response_model=CommentResponse)
async def update_comment(
    org_id: uuid.UUID,
    comment_id: uuid.UUID,
    payload: CommentUpdate,
    current_user: Annotated[User, Depends(get_current_user)],
    membership: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CommentResponse:
    """Edit a comment (author, owner, or admin only)."""
    return await CommentService(db).update_comment(
        org_id, comment_id, current_user, membership, payload
    )


@router.delete("/comments/{comment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_comment(
    org_id: uuid.UUID,
    comment_id: uuid.UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    membership: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Delete a comment (author, owner, or admin only)."""
    await CommentService(db).delete_comment(
        org_id, comment_id, current_user, membership
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
