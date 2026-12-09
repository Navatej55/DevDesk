from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import TokenResponse
from app.schemas.invitation import (
    InvitationAcceptRegisterRequest,
    InvitationPreviewResponse,
    PendingUserInvitationResponse,
)
from app.schemas.organization import OrganizationResponse
from app.services.auth_service import set_refresh_cookie
from app.services.invitation_service import InvitationService

router = APIRouter(prefix="/invitations", tags=["Invitations"])


@router.get("/pending", response_model=list[PendingUserInvitationResponse])
async def list_my_pending_invitations(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[PendingUserInvitationResponse]:
    """List active pending workspace invitations for the signed-in user."""
    return await InvitationService(db).list_pending_for_user(current_user)


@router.get("/{token}", response_model=InvitationPreviewResponse)
async def preview_invitation(
    token: str,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> InvitationPreviewResponse:
    """Return public metadata for a workspace invitation link."""
    return await InvitationService(db).get_preview(token)


@router.post(
    "/{token}/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
)
async def accept_invitation_and_register(
    token: str,
    payload: InvitationAcceptRegisterRequest,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TokenResponse:
    """Register a new user account directly into the invited workspace."""
    token_response, raw_refresh = await InvitationService(
        db
    ).accept_with_new_account(token, payload)
    set_refresh_cookie(response, raw_refresh)
    return token_response


@router.post("/{token}/accept", response_model=OrganizationResponse)
async def accept_invitation_authenticated(
    token: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrganizationResponse:
    """Accept a workspace invitation as an already-authenticated user."""
    return await InvitationService(db).accept_as_authenticated_user(
        token, current_user
    )


@router.post("/{token}/decline", status_code=status.HTTP_204_NO_CONTENT)
async def decline_invitation_authenticated(
    token: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Decline a workspace invitation as the invited user."""
    await InvitationService(db).decline_as_authenticated_user(
        token, current_user
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
