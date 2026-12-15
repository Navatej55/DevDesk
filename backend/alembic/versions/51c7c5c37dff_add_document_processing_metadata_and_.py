"""add_document_processing_metadata_and_cleanup

Revision ID: 51c7c5c37dff
Revises: f7337b8e9869
Create Date: 2026-12-14 21:50:17.856242

"""
from typing import Sequence, Union

from alembic import op
import pgvector.sqlalchemy
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '51c7c5c37dff'
down_revision: Union[str, None] = 'f7337b8e9869'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'storage_cleanup_records',
        sa.Column('organization_id', sa.UUID(), nullable=True),
        sa.Column('file_key', sa.String(length=1024), nullable=False),
        sa.Column('reason', sa.String(length=64), nullable=False),
        sa.Column('attempts', sa.Integer(), server_default=sa.text('0'), nullable=False),
        sa.Column('last_error', sa.Text(), nullable=True),
        sa.Column('next_retry_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('resolved_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint('attempts >= 0', name='ck_storage_cleanup_attempts'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('file_key'),
    )
    op.create_index('ix_storage_cleanup_pending', 'storage_cleanup_records', ['resolved_at', 'next_retry_at'], unique=False)
    op.create_index(op.f('ix_storage_cleanup_records_organization_id'), 'storage_cleanup_records', ['organization_id'], unique=False)

    op.add_column('document_chunks', sa.Column('char_count', sa.Integer(), nullable=True))
    op.add_column('document_chunks', sa.Column('page_number', sa.Integer(), nullable=True))
    op.add_column('document_chunks', sa.Column('page_end', sa.Integer(), nullable=True))
    op.create_unique_constraint('uq_document_chunks_doc_chunk_index', 'document_chunks', ['document_id', 'chunk_index'])
    op.create_check_constraint('ck_document_chunks_page_number_positive', 'document_chunks', 'page_number IS NULL OR page_number > 0')
    op.create_check_constraint('ck_document_chunks_page_end_positive', 'document_chunks', 'page_end IS NULL OR page_end > 0')
    op.create_check_constraint('ck_document_chunks_page_range', 'document_chunks', 'page_end IS NULL OR page_number IS NULL OR page_end >= page_number')
    op.create_check_constraint('ck_document_chunks_char_count', 'document_chunks', 'char_count IS NULL OR char_count >= 0')

    op.add_column('documents', sa.Column('error_message', sa.Text(), nullable=True))
    op.add_column('documents', sa.Column('processing_version', sa.Integer(), server_default=sa.text('1'), nullable=False))
    op.add_column('documents', sa.Column('chunk_count', sa.Integer(), server_default=sa.text('0'), nullable=False))
    op.add_column('documents', sa.Column('indexed_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('documents', sa.Column('processing_started_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('documents', sa.Column('processing_lease_expires_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('documents', sa.Column('processing_claim_token', sa.UUID(), nullable=True))
    op.create_index('ix_documents_status', 'documents', ['status'], unique=False)
    op.create_unique_constraint('uq_documents_file_key', 'documents', ['file_key'])
    op.create_check_constraint('ck_documents_chunk_count', 'documents', 'chunk_count >= 0')
    op.create_check_constraint('ck_documents_processing_version', 'documents', 'processing_version >= 1')


def downgrade() -> None:
    op.drop_constraint('ck_documents_processing_version', 'documents', type_='check')
    op.drop_constraint('ck_documents_chunk_count', 'documents', type_='check')
    op.drop_constraint('uq_documents_file_key', 'documents', type_='unique')
    op.drop_index('ix_documents_status', table_name='documents')
    op.drop_column('documents', 'processing_claim_token')
    op.drop_column('documents', 'processing_lease_expires_at')
    op.drop_column('documents', 'processing_started_at')
    op.drop_column('documents', 'indexed_at')
    op.drop_column('documents', 'chunk_count')
    op.drop_column('documents', 'processing_version')
    op.drop_column('documents', 'error_message')

    op.drop_constraint('ck_document_chunks_char_count', 'document_chunks', type_='check')
    op.drop_constraint('ck_document_chunks_page_range', 'document_chunks', type_='check')
    op.drop_constraint('ck_document_chunks_page_end_positive', 'document_chunks', type_='check')
    op.drop_constraint('ck_document_chunks_page_number_positive', 'document_chunks', type_='check')
    op.drop_constraint('uq_document_chunks_doc_chunk_index', 'document_chunks', type_='unique')
    op.drop_column('document_chunks', 'page_end')
    op.drop_column('document_chunks', 'page_number')
    op.drop_column('document_chunks', 'char_count')

    op.drop_index(op.f('ix_storage_cleanup_records_organization_id'), table_name='storage_cleanup_records')
    op.drop_index('ix_storage_cleanup_pending', table_name='storage_cleanup_records')
    op.drop_table('storage_cleanup_records')
