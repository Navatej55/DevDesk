from fastapi import APIRouter

from app.api.v1.endpoints import (
    ai,
    auth,
    comments,
    documents,
    health,
    invitations,
    issues,
    orgs,
    projects,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(orgs.router)
api_router.include_router(invitations.router)
api_router.include_router(projects.router)
api_router.include_router(issues.router)
api_router.include_router(comments.router)
api_router.include_router(documents.router)
api_router.include_router(ai.router)
