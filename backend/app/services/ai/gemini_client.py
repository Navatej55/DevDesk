import asyncio
import logging
from typing import Any

import httpx

from app.services.ai.exceptions import (
    AIProviderError,
    AIRateLimitError,
    AITimeoutError,
)

logger = logging.getLogger("devdesk.ai.gemini")

DEFAULT_GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta"


def _extract_error_message(response: httpx.Response) -> str:
    """Extract a sanitized error detail from a Gemini HTTP response without leaking secrets."""
    try:
        payload = response.json()
        if isinstance(payload, dict):
            err = payload.get("error")
            if isinstance(err, dict) and isinstance(err.get("message"), str):
                return err["message"]
    except ValueError:
        pass
    return f"HTTP {response.status_code}"


async def post_gemini_json(
    *,
    path: str,
    api_key: str,
    payload: dict[str, Any],
    timeout_seconds: float,
    base_url: str = DEFAULT_GEMINI_BASE_URL,
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Execute an async POST JSON request against the Gemini REST API."""
    clean_base = base_url.rstrip("/")
    clean_path = path if path.startswith("/") else f"/{path}"
    url = f"{clean_base}{clean_path}"
    headers = {
        "x-goog-api-key": api_key,
        "Content-Type": "application/json",
    }

    async def _send(http_client: httpx.AsyncClient) -> httpx.Response:
        return await http_client.post(
            url,
            headers=headers,
            json=payload,
            timeout=timeout_seconds,
        )

    transient_statuses = {502, 503, 504}
    max_attempts = 2
    response: httpx.Response | None = None

    for attempt in range(1, max_attempts + 1):
        try:
            if client is not None:
                response = await _send(client)
            else:
                async with httpx.AsyncClient(timeout=timeout_seconds) as managed_client:
                    response = await _send(managed_client)
        except httpx.TimeoutException as exc:
            logger.warning("Gemini API request timed out after %.1fs on %s", timeout_seconds, clean_path)
            raise AITimeoutError(
                f"Gemini API request timed out after {timeout_seconds:.1f}s.",
            ) from exc
        except httpx.HTTPError as exc:
            logger.warning("Gemini API transport error on %s: %s", clean_path, exc.__class__.__name__)
            raise AIProviderError("Failed to communicate with Gemini API.") from exc

        if response.status_code in transient_statuses and attempt < max_attempts:
            logger.warning(
                "Gemini API transient HTTP %s on %s; retrying attempt %s/%s",
                response.status_code,
                clean_path,
                attempt + 1,
                max_attempts,
            )
            await asyncio.sleep(0.4)
            continue
        break

    assert response is not None

    if response.status_code == 429:
        retry_after_raw = response.headers.get("Retry-After")
        retry_after = (
            int(retry_after_raw)
            if retry_after_raw and retry_after_raw.isdigit()
            else None
        )
        detail = _extract_error_message(response)
        logger.warning("Gemini API rate limit (429) on %s: %s", clean_path, detail)
        raise AIRateLimitError(
            f"Gemini API rate limit exceeded: {detail}",
            retry_after=retry_after,
        )

    if response.status_code >= 400:
        detail = _extract_error_message(response)
        logger.warning(
            "Gemini API error HTTP %s on %s: %s",
            response.status_code,
            clean_path,
            detail,
        )
        raise AIProviderError(
            f"Gemini API error ({response.status_code}): {detail}",
            status_code=response.status_code,
        )

    try:
        data = response.json()
    except ValueError as exc:
        raise AIProviderError("Gemini API returned invalid JSON.") from exc

    if not isinstance(data, dict):
        raise AIProviderError("Gemini API returned unexpected non-object JSON.")
    return data
