from redis.asyncio import Redis

from app.core.config import get_settings

_redis_client: Redis | None = None


def get_redis() -> Redis:
    """Return a shared async Redis client."""
    global _redis_client
    if _redis_client is None:
        settings = get_settings()
        _redis_client = Redis.from_url(
            settings.REDIS_URL,
            encoding="utf-8",
            decode_responses=True,
        )
    return _redis_client


async def close_redis() -> None:
    """Close the shared Redis client on application shutdown."""
    global _redis_client
    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None


async def blacklist_jti(jti: str, ttl_seconds: int) -> None:
    """Revoke an access token's jti in Redis until its natural expiration."""
    if ttl_seconds <= 0:
        return
    try:
        await get_redis().setex(f"revoked_jti:{jti}", ttl_seconds, "1")
    except Exception:
        # Do not block logout if Redis is temporarily unavailable
        pass


async def is_jti_blacklisted(jti: str) -> bool:
    """Check whether an access token jti has been revoked."""
    try:
        return bool(await get_redis().exists(f"revoked_jti:{jti}"))
    except Exception:
        return False
