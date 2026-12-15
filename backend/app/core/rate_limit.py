import logging
from collections.abc import Callable, Coroutine
from typing import Any, Literal

from fastapi import HTTPException, Request, status
from redis.exceptions import RedisError

from app.core.config import get_settings
from app.core.redis import get_redis

logger = logging.getLogger("devdesk.rate_limit")

AuthRateAction = Literal["login", "register", "refresh"]


async def enforce_rate_limit(
    *,
    scope: str,
    client_ip: str,
    max_requests: int,
    window_seconds: int,
) -> None:
    """Apply a Redis fixed-window counter and raise HTTP 429 when exceeded."""
    key = f"rl:{scope}:{client_ip}"
    try:
        redis = get_redis()
        count = await redis.incr(key)
        if count == 1:
            await redis.expire(key, window_seconds)
        if count > max_requests:
            ttl = await redis.ttl(key)
            retry_after = max(1, int(ttl) if ttl and ttl > 0 else window_seconds)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many authentication attempts. Please try again shortly.",
                headers={"Retry-After": str(retry_after)},
            )
    except HTTPException:
        raise
    except (RedisError, OSError) as exc:
        # Fail open on rate-limiter infrastructure errors while logging visibly.
        logger.warning("Rate-limit check skipped for scope '%s' due to Redis error: %s", scope, exc)


def auth_rate_limit(
    action: AuthRateAction,
) -> Callable[[Request], Coroutine[Any, Any, None]]:
    """Return a FastAPI dependency rate-limiting an auth endpoint per client IP."""

    async def _dependency(request: Request) -> None:
        settings = get_settings()
        if not settings.RATE_LIMIT_ENABLED:
            return

        limits = {
            "login": settings.AUTH_LOGIN_RATE_LIMIT,
            "register": settings.AUTH_REGISTER_RATE_LIMIT,
            "refresh": settings.AUTH_REFRESH_RATE_LIMIT,
        }
        client_ip = request.client.host if request.client else "unknown"
        await enforce_rate_limit(
            scope=f"auth:{action}",
            client_ip=client_ip,
            max_requests=limits[action],
            window_seconds=settings.AUTH_RATE_LIMIT_WINDOW_SECONDS,
        )

    return _dependency
