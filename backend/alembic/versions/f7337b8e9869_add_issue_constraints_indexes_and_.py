"""add_issue_constraints_indexes_and_restrict_fk

Revision ID: f7337b8e9869
Revises: fc35baee1154
Create Date: 2026-12-09 21:36:52.758205

"""
from typing import Sequence, Union

from alembic import op
import pgvector.sqlalchemy
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f7337b8e9869'
down_revision: Union[str, None] = 'fc35baee1154'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index(op.f('ix_issues_priority'), 'issues', ['priority'], unique=False)
    op.create_index(op.f('ix_issues_reporter_id'), 'issues', ['reporter_id'], unique=False)
    op.create_index(op.f('ix_issues_status'), 'issues', ['status'], unique=False)
    op.drop_constraint('issues_project_id_fkey', 'issues', type_='foreignkey')
    op.create_foreign_key(
        'issues_project_id_fkey',
        'issues',
        'projects',
        ['project_id'],
        ['id'],
        ondelete='RESTRICT',
    )
    op.create_check_constraint(
        'ck_projects_key_format',
        'projects',
        "key ~ '^[A-Z][A-Z0-9]{1,15}$'",
    )
    op.create_check_constraint(
        'ck_issues_type',
        'issues',
        "type IN ('task', 'bug')",
    )
    op.create_check_constraint(
        'ck_issues_status',
        'issues',
        "status IN ('todo', 'in_progress', 'in_review', 'done')",
    )
    op.create_check_constraint(
        'ck_issues_priority',
        'issues',
        "priority IN ('low', 'medium', 'high', 'urgent')",
    )


def downgrade() -> None:
    op.drop_constraint('ck_issues_priority', 'issues', type_='check')
    op.drop_constraint('ck_issues_status', 'issues', type_='check')
    op.drop_constraint('ck_issues_type', 'issues', type_='check')
    op.drop_constraint('ck_projects_key_format', 'projects', type_='check')
    op.drop_constraint('issues_project_id_fkey', 'issues', type_='foreignkey')
    op.create_foreign_key(
        'issues_project_id_fkey',
        'issues',
        'projects',
        ['project_id'],
        ['id'],
        ondelete='CASCADE',
    )
    op.drop_index(op.f('ix_issues_status'), table_name='issues')
    op.drop_index(op.f('ix_issues_reporter_id'), table_name='issues')
    op.drop_index(op.f('ix_issues_priority'), table_name='issues')
