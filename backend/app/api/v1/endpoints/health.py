import asyncio

from fastapi import APIRouter

from app.core.config import get_settings
from app.core.redis import check_redis_connection
from app.db.session import check_db_connection
from app.schemas.health import HealthResponse

router = APIRouter()


@router.get("/health", response_model=HealthResponse, tags=["Health"])
async def health_check() -> HealthResponse:
    """Return service health, PostgreSQL, and Redis connectivity status."""
    settings = get_settings()
    db_ok, redis_ok = await asyncio.gather(
        check_db_connection(),
        check_redis_connection(),
    )

    return HealthResponse(
        status="ok" if (db_ok and redis_ok) else "degraded",
        app_name=settings.APP_NAME,
        environment=settings.ENVIRONMENT,
        database="connected" if db_ok else "disconnected",
        redis="connected" if redis_ok else "disconnected",
    )
