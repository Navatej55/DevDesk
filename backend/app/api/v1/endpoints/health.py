from fastapi import APIRouter

from app.core.config import get_settings
from app.db.session import check_db_connection
from app.schemas.health import HealthResponse

router = APIRouter()


@router.get("/health", response_model=HealthResponse, tags=["Health"])
async def health_check() -> HealthResponse:
    """Return service health and database connectivity status."""
    settings = get_settings()
    db_ok = await check_db_connection()

    return HealthResponse(
        status="ok" if db_ok else "degraded",
        app_name=settings.APP_NAME,
        environment=settings.ENVIRONMENT,
        database="connected" if db_ok else "disconnected",
    )
