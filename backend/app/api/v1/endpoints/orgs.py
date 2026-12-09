import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_current_org_membership,
    get_current_user,
    require_org_roles,
)
from app.db.session import get_db
from app.models.organization import Membership, MembershipRole
from app.models.user import User
from app.schemas.invitation import InvitationCreate, InvitationResponse
from app.schemas.organization import (
    MemberAddRequest,
    MemberResponse,
    MemberRoleUpdate,
    OrganizationCreate,
    OrganizationResponse,
    OrganizationUpdate,
)
from app.services.invitation_service import InvitationService
from app.services.organization_service import OrganizationService

router = APIRouter(prefix="/orgs", tags=["Organizations"])


@router.get("", response_model=list[OrganizationResponse])
async def list_organizations(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[OrganizationResponse]:
    """Return all organizations the current user belongs to."""
    return await OrganizationService(db).list_user_organizations(current_user)


@router.post(
    "",
    response_model=OrganizationResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_organization(
    payload: OrganizationCreate,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrganizationResponse:
    """Create a new organization workspace owned by the current user."""
    return await OrganizationService(db).create_organization(current_user, payload)


@router.get("/{org_id}", response_model=OrganizationResponse)
async def get_organization(
    org_id: uuid.UUID,
    membership: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrganizationResponse:
    """Fetch a single organization if the user is a member."""
    return await OrganizationService(db).get_organization(org_id, membership)


@router.patch("/{org_id}", response_model=OrganizationResponse)
async def update_organization(
    org_id: uuid.UUID,
    payload: OrganizationUpdate,
    membership: Annotated[
        Membership,
        Depends(require_org_roles(MembershipRole.OWNER, MembershipRole.ADMIN)),
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrganizationResponse:
    """Update organization details (owner or admin only)."""
    return await OrganizationService(db).update_organization(
        org_id, membership, payload
    )


@router.delete("/{org_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_organization(
    org_id: uuid.UUID,
    _: Annotated[
        Membership,
        Depends(require_org_roles(MembershipRole.OWNER)),
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Delete an organization workspace (owner only)."""
    await OrganizationService(db).delete_organization(org_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{org_id}/members", response_model=list[MemberResponse])
async def list_organization_members(
    org_id: uuid.UUID,
    _: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[MemberResponse]:
    """List all members of an organization."""
    return await OrganizationService(db).list_members(org_id)


@router.post(
    "/{org_id}/members",
    response_model=MemberResponse,
    status_code=status.HTTP_201_CREATED,
)
async def add_organization_member(
    org_id: uuid.UUID,
    payload: MemberAddRequest,
    _: Annotated[
        Membership,
        Depends(require_org_roles(MembershipRole.OWNER, MembershipRole.ADMIN)),
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MemberResponse:
    """Add an existing user to the organization by email (owner or admin only)."""
    return await OrganizationService(db).add_member(org_id, payload)


@router.patch(
    "/{org_id}/members/{member_user_id}",
    response_model=MemberResponse,
)
async def update_organization_member_role(
    org_id: uuid.UUID,
    member_user_id: uuid.UUID,
    payload: MemberRoleUpdate,
    _: Annotated[
        Membership,
        Depends(require_org_roles(MembershipRole.OWNER)),
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MemberResponse:
    """Update a member's role inside an organization (owner only)."""
    return await OrganizationService(db).update_member_role(
        org_id, member_user_id, payload
    )


@router.delete(
    "/{org_id}/members/{member_user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_organization_member(
    org_id: uuid.UUID,
    member_user_id: uuid.UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    membership: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Remove a member from an organization or leave the workspace."""
    await OrganizationService(db).remove_member(
        org_id, current_user, membership, member_user_id
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{org_id}/invitations", response_model=list[InvitationResponse])
async def list_organization_invitations(
    org_id: uuid.UUID,
    _: Annotated[
        Membership,
        Depends(require_org_roles(MembershipRole.OWNER, MembershipRole.ADMIN)),
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[InvitationResponse]:
    """List invitations for an organization (owner or admin only)."""
    return await InvitationService(db).list_invitations(org_id)


@router.post(
    "/{org_id}/invitations",
    response_model=InvitationResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_organization_invitation(
    org_id: uuid.UUID,
    payload: InvitationCreate,
    current_user: Annotated[User, Depends(get_current_user)],
    _: Annotated[
        Membership,
        Depends(require_org_roles(MembershipRole.OWNER, MembershipRole.ADMIN)),
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> InvitationResponse:
    """Create a tokenized invitation link for an email address."""
    return await InvitationService(db).create_invitation(
        org_id, current_user, payload
    )


@router.delete(
    "/{org_id}/invitations/{invitation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def revoke_organization_invitation(
    org_id: uuid.UUID,
    invitation_id: uuid.UUID,
    _: Annotated[
        Membership,
        Depends(require_org_roles(MembershipRole.OWNER, MembershipRole.ADMIN)),
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Revoke a pending organization invitation."""
    await InvitationService(db).revoke_invitation(org_id, invitation_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
