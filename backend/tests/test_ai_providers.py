import json
from typing import Any

import httpx
import pytest

from app.services.ai import (
    AIProviderError,
    AIRateLimitError,
    AITimeoutError,
    GeminiEmbeddingProvider,
    GeminiLLMProvider,
    InvalidEmbeddingResponseError,
)


def _mock_vector(seed: float = 0.01, dims: int = 1536) -> list[float]:
    return [seed + (i * 1e-6) for i in range(dims)]


@pytest.mark.asyncio
async def test_gemini_embedding_provider_document_batching_and_query_task_types() -> None:
    """Document batching uses RETRIEVAL_DOCUMENT and query uses RETRIEVAL_QUERY at 1536 dims."""
    captured: list[tuple[str, dict[str, str], dict[str, Any]]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        captured.append((str(request.url), dict(request.headers), body))

        if request.url.path.endswith(":batchEmbedContents"):
            count = len(body["requests"])
            return httpx.Response(
                200,
                json={"embeddings": [{"values": _mock_vector(0.1 * (i + 1))} for i in range(count)]},
            )
        if request.url.path.endswith(":embedContent"):
            return httpx.Response(
                200,
                json={"embedding": {"values": _mock_vector(0.5)}},
            )
        return httpx.Response(404, json={"error": {"message": "Not found"}})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = GeminiEmbeddingProvider(
            api_key="fake-gemini-key",
            model="gemini-embedding-2",
            dimension=1536,
            batch_size=2,
            client=client,
        )

        # Empty input short-circuits cleanly
        assert await provider.embed_documents([]) == []

        # 5 documents with batch_size=2 -> 3 batchEmbedContents calls (2 + 2 + 1)
        doc_vectors = await provider.embed_documents(["d1", "d2", "d3", "d4", "d5"])
        assert len(doc_vectors) == 5
        assert all(len(vec) == 1536 for vec in doc_vectors)

        query_vec = await provider.embed_query("How does authentication work?")
        assert len(query_vec) == 1536

    assert len(captured) == 4
    for idx in range(3):
        url, headers, payload = captured[idx]
        assert url.endswith("/models/gemini-embedding-2:batchEmbedContents")
        assert headers["x-goog-api-key"] == "fake-gemini-key"
        for req in payload["requests"]:
            assert req["taskType"] == "RETRIEVAL_DOCUMENT"
            assert req["outputDimensionality"] == 1536

    q_url, q_headers, q_payload = captured[3]
    assert q_url.endswith("/models/gemini-embedding-2:embedContent")
    assert q_headers["x-goog-api-key"] == "fake-gemini-key"
    assert q_payload["taskType"] == "RETRIEVAL_QUERY"
    assert q_payload["outputDimensionality"] == 1536


@pytest.mark.asyncio
async def test_gemini_embedding_provider_validation_and_error_handling() -> None:
    """Wrong dimensions, batch mismatches, HTTP 429, and HTTP 500 fail cleanly."""
    # 1. Wrong dimension count
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(
            lambda _: httpx.Response(200, json={"embedding": {"values": [0.1, 0.2]}})
        )
    ) as client:
        provider = GeminiEmbeddingProvider(api_key="k", client=client)
        with pytest.raises(InvalidEmbeddingResponseError, match="expected 1536"):
            await provider.embed_query("auth flow")

    # 2. Batch count mismatch
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(
            lambda _: httpx.Response(
                200, json={"embeddings": [{"values": _mock_vector()}]}
            )
        )
    ) as client:
        provider = GeminiEmbeddingProvider(api_key="k", client=client)
        with pytest.raises(InvalidEmbeddingResponseError, match="batch size 2"):
            await provider.embed_documents(["doc 1", "doc 2"])

    # 3. Non-numeric / boolean vector values rejected
    bad_vec: list[Any] = [0.1] * 1535 + [True]
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(
            lambda _: httpx.Response(200, json={"embedding": {"values": bad_vec}})
        )
    ) as client:
        provider = GeminiEmbeddingProvider(api_key="k", client=client)
        with pytest.raises(InvalidEmbeddingResponseError, match="non-numeric"):
            await provider.embed_query("auth flow")

    # 4. Rate limiting (HTTP 429)
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(
            lambda _: httpx.Response(
                429,
                headers={"Retry-After": "12"},
                json={"error": {"message": "Quota exceeded"}},
            )
        )
    ) as client:
        provider = GeminiEmbeddingProvider(api_key="k", client=client)
        with pytest.raises(AIRateLimitError) as rl_exc:
            await provider.embed_query("auth flow")
        assert rl_exc.value.retry_after == 12

    # 5. Upstream 500 error
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(
            lambda _: httpx.Response(500, json={"error": {"message": "Internal error"}})
        )
    ) as client:
        provider = GeminiEmbeddingProvider(api_key="k", client=client)
        with pytest.raises(AIProviderError) as err_exc:
            await provider.embed_query("auth flow")
        assert err_exc.value.status_code == 500


@pytest.mark.asyncio
async def test_gemini_llm_provider_success_error_and_timeout() -> None:
    """Verify GeminiLLMProvider structured response, HTTP error, and timeout handling."""
    captured_payloads: list[dict[str, Any]] = []

    def success_handler(request: httpx.Request) -> httpx.Response:
        captured_payloads.append(json.loads(request.content.decode("utf-8")))
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {"parts": [{"text": "JWT tokens are validated via middleware."}]},
                        "finishReason": "STOP",
                    }
                ],
                "usageMetadata": {
                    "promptTokenCount": 24,
                    "candidatesTokenCount": 9,
                    "totalTokenCount": 33,
                },
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(success_handler)) as client:
        llm = GeminiLLMProvider(api_key="fake-key", model="gemini-2.5-flash", client=client)
        result = await llm.generate_answer(
            prompt="Explain auth",
            system_instruction="Answer concisely from docs.",
            temperature=0.1,
            max_output_tokens=256,
        )

    assert result.text == "JWT tokens are validated via middleware."
    assert result.provider == "gemini"
    assert result.model == "gemini-2.5-flash"
    assert result.finish_reason == "STOP"
    assert result.prompt_tokens == 24
    assert result.completion_tokens == 9
    assert result.total_tokens == 33
    assert captured_payloads[0]["systemInstruction"]["parts"][0]["text"] == "Answer concisely from docs."
    assert captured_payloads[0]["generationConfig"] == {
        "temperature": 0.1,
        "maxOutputTokens": 256,
    }

    # Timeout
    def timeout_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timed out", request=request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(timeout_handler)) as client:
        llm = GeminiLLMProvider(api_key="fake-key", timeout_seconds=1.5, client=client)
        with pytest.raises(AITimeoutError, match="1.5s"):
            await llm.generate_answer(prompt="Explain auth")

    # Safety-blocked / empty candidate response
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(
            lambda _: httpx.Response(
                200,
                json={"candidates": [], "promptFeedback": {"blockReason": "SAFETY"}},
            )
        )
    ) as client:
        llm = GeminiLLMProvider(api_key="fake-key", client=client)
        with pytest.raises(AIProviderError, match="SAFETY"):
            await llm.generate_answer(prompt="Explain auth")

    # Transient upstream 503 retries once and recovers
    attempts = 0

    def transient_503_then_ok(_: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            return httpx.Response(503, json={"error": {"message": "Model overloaded"}})
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {"parts": [{"text": "Recovered after 503."}]},
                        "finishReason": "STOP",
                    }
                ]
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(transient_503_then_ok)) as client:
        llm = GeminiLLMProvider(api_key="fake-key", client=client)
        recovered = await llm.generate_answer(prompt="Explain auth")
    assert recovered.text == "Recovered after 503."
    assert attempts == 2
