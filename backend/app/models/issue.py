import enum
import uuid
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDMixin

if TYPE_CHECKING:
    from app.models.project import Project
    from app.models.user import User


class IssueType(str, enum.Enum):
    """Category of work item."""

    TASK = "task"
    BUG = "bug"


class IssueStatus(str, enum.Enum):
    """Workflow state of an issue."""

    TODO = "todo"
    IN_PROGRESS = "in_progress"
    IN_REVIEW = "in_review"
    DONE = "done"


class IssuePriority(str, enum.Enum):
    """Urgency level of an issue."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    URGENT = "urgent"


class Issue(UUIDMixin, TimestampMixin, Base):
    """Trackable development task or bug within a project."""

    __tablename__ = "issues"
    __table_args__ = (
        UniqueConstraint("project_id", "issue_number", name="uq_issue_project_number"),
        CheckConstraint("type IN ('task', 'bug')", name="ck_issues_type"),
        CheckConstraint(
            "status IN ('todo', 'in_progress', 'in_review', 'done')",
            name="ck_issues_status",
        ),
        CheckConstraint(
            "priority IN ('low', 'medium', 'high', 'urgent')",
            name="ck_issues_priority",
        ),
    )

    project_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("projects.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    issue_number: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    type: Mapped[str] = mapped_column(
        String(32), default=IssueType.TASK.value, nullable=False
    )
    status: Mapped[str] = mapped_column(
        String(32), default=IssueStatus.TODO.value, index=True, nullable=False
    )
    priority: Mapped[str] = mapped_column(
        String(32), default=IssuePriority.MEDIUM.value, index=True, nullable=False
    )
    reporter_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    assignee_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )

    project: Mapped["Project"] = relationship(back_populates="issues")
    reporter: Mapped["User | None"] = relationship(
        "User", foreign_keys=[reporter_id]
    )
    assignee: Mapped["User | None"] = relationship(
        "User", foreign_keys=[assignee_id]
    )
    comments: Mapped[list["Comment"]] = relationship(
        back_populates="issue",
        cascade="all, delete-orphan",
    )


class Comment(UUIDMixin, TimestampMixin, Base):
    """Discussion comment attached to an issue."""

    __tablename__ = "comments"

    issue_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("issues.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    author_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    body: Mapped[str] = mapped_column(Text, nullable=False)

    issue: Mapped["Issue"] = relationship(back_populates="comments")
    author: Mapped["User | None"] = relationship(
        "User", foreign_keys=[author_id]
    )
