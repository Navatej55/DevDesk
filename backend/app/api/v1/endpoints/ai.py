import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_org_membership, get_current_user
from app.db.session import get_db
from app.models.organization import Membership
from app.models.user import User
from app.schemas.ai import AskQuestionRequest, AskQuestionResponse
from app.services.ai import get_embedding_provider, get_llm_provider
from app.services.ai.exceptions import AIConfigurationError
from app.services.ai.interfaces import EmbeddingProvider, LLMProvider
from app.services.rag_service import RagService

router = APIRouter(prefix="/orgs/{org_id}/ai", tags=["AI Assistant"])


def get_embedding_provider_dep() -> EmbeddingProvider:
    """FastAPI dependency returning the configured EmbeddingProvider."""
    try:
        return get_embedding_provider()
    except AIConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Embedding provider is not configured.",
        ) from exc


def get_llm_provider_dep() -> LLMProvider:
    """FastAPI dependency returning the configured LLMProvider."""
    try:
        return get_llm_provider()
    except AIConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="LLM provider is not configured.",
        ) from exc


@router.post("/ask", response_model=AskQuestionResponse)
async def ask_ai_question(
    org_id: uuid.UUID,
    payload: AskQuestionRequest,
    _: Annotated[User, Depends(get_current_user)],
    __: Annotated[Membership, Depends(get_current_org_membership)],
    db: Annotated[AsyncSession, Depends(get_db)],
    embedding_provider: Annotated[
        EmbeddingProvider, Depends(get_embedding_provider_dep)
    ],
    llm_provider: Annotated[LLMProvider, Depends(get_llm_provider_dep)],
) -> AskQuestionResponse:
    """Answer an organization-scoped developer question grounded strictly in indexed docs."""
    return await RagService(
        db,
        embedding_provider=embedding_provider,
        llm_provider=llm_provider,
    ).ask(org_id=org_id, payload=payload)
