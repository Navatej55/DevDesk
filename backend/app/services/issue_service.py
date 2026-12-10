import uuid

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.issue import Issue, IssuePriority, IssueStatus, IssueType
from app.models.organization import Membership, MembershipRole
from app.models.user import User
from app.repositories.issue_repository import IssueRepository
from app.repositories.organization_repository import OrganizationRepository
from app.repositories.project_repository import ProjectRepository
from app.repositories.user_repository import UserRepository
from app.schemas.issue import (
    IssueCreate,
    IssueListResponse,
    IssueProjectSummary,
    IssueResponse,
    IssueStatsResponse,
    IssueUpdate,
    IssueUserSummary,
)


class IssueService:
    """Business logic for organization-scoped issue tracking."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.issue_repo = IssueRepository(db)
        self.project_repo = ProjectRepository(db)
        self.org_repo = OrganizationRepository(db)
        self.user_repo = UserRepository(db)

    @staticmethod
    def _to_user_summary(user: User | None) -> IssueUserSummary | None:
        if user is None:
            return None
        return IssueUserSummary(
            id=user.id,
            full_name=user.full_name,
            email=user.email,
        )

    @classmethod
    def _to_response(cls, issue: Issue, comment_count: int) -> IssueResponse:
        project_summary = IssueProjectSummary(
            id=issue.project.id,
            name=issue.project.name,
            key=issue.project.key,
        )
        return IssueResponse(
            id=issue.id,
            organization_id=issue.organization_id,
            project_id=issue.project_id,
            issue_number=issue.issue_number,
            issue_key=f"{issue.project.key}-{issue.issue_number}",
            title=issue.title,
            description=issue.description,
            type=issue.type,
            status=issue.status,
            priority=issue.priority,
            project=project_summary,
            reporter=cls._to_user_summary(issue.reporter),
            assignee=cls._to_user_summary(issue.assignee),
            comment_count=comment_count,
            created_at=issue.created_at,
            updated_at=issue.updated_at,
        )

    async def _validate_assignee(
        self, org_id: uuid.UUID, assignee_id: uuid.UUID
    ) -> None:
        """Ensure the assignee exists, is active, and belongs to the organization."""
        user = await self.user_repo.get_by_id(assignee_id)
        if user is None or not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Assignee must be an active user.",
            )
        membership = await self.org_repo.get_membership(
            user_id=assignee_id, organization_id=org_id
        )
        if membership is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Assignee must be a member of this organization.",
            )

    async def create_issue(
        self,
        org_id: uuid.UUID,
        project_id: uuid.UUID,
        current_user: User,
        payload: IssueCreate,
    ) -> IssueResponse:
        """Create an issue using SELECT FOR UPDATE on the parent Project row."""
        # Step 1 & 2: Acquire row-level FOR UPDATE lock on the parent project.
        project = await self.project_repo.get_by_id_for_update(project_id, org_id)
        if project is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Project not found.",
            )

        if payload.assignee_id is not None:
            await self._validate_assignee(org_id, payload.assignee_id)

        # Step 3 & 4: Compute MAX(issue_number) + 1 and insert while holding the lock.
        next_number = await self.issue_repo.get_next_issue_number(
            project_id, org_id
        )
        issue = await self.issue_repo.create(
            project_id=project.id,
            organization_id=org_id,
            issue_number=next_number,
            title=payload.title,
            description=payload.description,
            issue_type=payload.type.value,
            status=payload.status.value,
            priority=payload.priority.value,
            reporter_id=current_user.id,
            assignee_id=payload.assignee_id,
        )
        # Step 5: Commit releases the FOR UPDATE row lock atomically.
        await self.db.commit()

        details = await self.issue_repo.get_with_details(issue.id, org_id)
        assert details is not None
        loaded_issue, comment_count = details
        return self._to_response(loaded_issue, comment_count)

    async def list_issues(
        self,
        *,
        org_id: uuid.UUID,
        current_user: User,
        project_id: uuid.UUID | None = None,
        status_filter: IssueStatus | None = None,
        priority_filter: IssuePriority | None = None,
        type_filter: IssueType | None = None,
        assignee_filter: str | None = None,
        q: str | None = None,
        limit: int = 20,
        offset: int = 0,
        sort_by: str = "created_at",
        sort_order: str = "desc",
    ) -> IssueListResponse:
        """List issues in an organization with server-side filters and pagination."""
        resolved_assignee_id: uuid.UUID | None = None
        if assignee_filter is not None:
            if assignee_filter.strip().lower() == "me":
                resolved_assignee_id = current_user.id
            else:
                try:
                    resolved_assignee_id = uuid.UUID(assignee_filter)
                except ValueError:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail="Invalid assignee_id filter.",
                    )

        rows, total = await self.issue_repo.list_filtered(
            organization_id=org_id,
            project_id=project_id,
            status=status_filter,
            priority=priority_filter,
            issue_type=type_filter,
            assignee_id=resolved_assignee_id,
            q=q,
            limit=limit,
            offset=offset,
            sort_by=sort_by,
            sort_order=sort_order,
        )
        items = [self._to_response(issue, count) for issue, count in rows]
        return IssueListResponse(
            items=items,
            total=total,
            limit=limit,
            offset=offset,
        )

    async def get_stats(
        self, org_id: uuid.UUID, current_user: User
    ) -> IssueStatsResponse:
        """Return DB-computed issue statistics for the organization dashboard."""
        total, open_count, assigned_open = await self.issue_repo.get_workspace_counts(
            org_id, current_user.id
        )
        return IssueStatsResponse(
            total_issues=total,
            open_issues=open_count,
            assigned_to_me_open=assigned_open,
        )

    async def get_issue(
        self, org_id: uuid.UUID, issue_id: uuid.UUID
    ) -> IssueResponse:
        """Fetch a single issue scoped to an organization."""
        details = await self.issue_repo.get_with_details(issue_id, org_id)
        if details is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Issue not found.",
            )
        issue, comment_count = details
        return self._to_response(issue, comment_count)

    async def update_issue(
        self,
        org_id: uuid.UUID,
        issue_id: uuid.UUID,
        payload: IssueUpdate,
    ) -> IssueResponse:
        """Apply partial updates to an issue."""
        issue = await self.issue_repo.get_by_id(issue_id, org_id)
        if issue is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Issue not found.",
            )

        fields = payload.model_fields_set
        if "title" in fields:
            if payload.title is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Issue title cannot be null.",
                )
            issue.title = payload.title

        if "description" in fields:
            issue.description = payload.description

        if "type" in fields:
            if payload.type is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Issue type cannot be null.",
                )
            issue.type = payload.type.value

        if "status" in fields:
            if payload.status is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Issue status cannot be null.",
                )
            issue.status = payload.status.value

        if "priority" in fields:
            if payload.priority is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Issue priority cannot be null.",
                )
            issue.priority = payload.priority.value

        if "assignee_id" in fields:
            if payload.assignee_id is not None:
                await self._validate_assignee(org_id, payload.assignee_id)
            issue.assignee_id = payload.assignee_id

        await self.db.commit()

        details = await self.issue_repo.get_with_details(issue.id, org_id)
        assert details is not None
        updated_issue, comment_count = details
        return self._to_response(updated_issue, comment_count)

    async def delete_issue(
        self,
        org_id: uuid.UUID,
        issue_id: uuid.UUID,
        current_user: User,
        membership: Membership,
    ) -> None:
        """Delete an issue if the user is owner, admin, or the issue's reporter."""
        issue = await self.issue_repo.get_by_id(issue_id, org_id)
        if issue is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Issue not found.",
            )

        is_privileged = membership.role in {
            MembershipRole.OWNER.value,
            MembershipRole.ADMIN.value,
        }
        is_reporter = issue.reporter_id == current_user.id
        if not is_privileged and not is_reporter:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only workspace owners, admins, or the issue reporter can delete this issue.",
            )

        await self.issue_repo.delete(issue)
        await self.db.commit()
