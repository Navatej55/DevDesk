from collections.abc import Generator

import pytest
from redis import Redis

from app.core.config import get_settings


@pytest.fixture(autouse=True)
def reset_localhost_auth_rate_limits() -> Generator[None, None, None]:
    """Ensure localhost auth rate-limit keys in Redis do not leak across isolated tests."""
    settings = get_settings()
    client = Redis.from_url(settings.REDIS_URL)
    try:
        client.delete(
            "rl:auth:register:127.0.0.1",
            "rl:auth:login:127.0.0.1",
            "rl:auth:refresh:127.0.0.1",
        )
    except Exception:
        pass
    finally:
        client.close()
    yield
