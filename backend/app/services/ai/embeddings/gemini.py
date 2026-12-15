import math
from collections.abc import Sequence
from typing import Any

import httpx

from app.services.ai.exceptions import (
    AIConfigurationError,
    InvalidEmbeddingResponseError,
)
from app.services.ai.gemini_client import DEFAULT_GEMINI_BASE_URL, post_gemini_json


class GeminiEmbeddingProvider:
    """Google Gemini embedding provider using gemini-embedding-2 (1536 dims)."""

    provider_name = "gemini"

    def __init__(
        self,
        *,
        api_key: str,
        model: str = "gemini-embedding-2",
        dimension: int = 1536,
        batch_size: int = 32,
        timeout_seconds: float = 30.0,
        base_url: str = DEFAULT_GEMINI_BASE_URL,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        if not api_key or not api_key.strip():
            raise AIConfigurationError("Gemini embedding API key is required.")
        if not model or not model.strip():
            raise AIConfigurationError("Gemini embedding model name is required.")
        if dimension <= 0:
            raise AIConfigurationError("Embedding dimension must be positive.")
        if not (1 <= batch_size <= 100):
            raise AIConfigurationError("Embedding batch size must be between 1 and 100.")

        self._api_key = api_key.strip()
        self.model_name = model.strip()
        self.dimension = dimension
        self.batch_size = batch_size
        self.timeout_seconds = timeout_seconds
        self.base_url = base_url
        self._client = client

    def _validate_vector(self, raw_embedding: Any, *, index: int | None = None) -> list[float]:
        """Validate embedding shape, numeric types, and exact dimensionality."""
        prefix = f"Embedding at batch index {index}" if index is not None else "Embedding"
        if not isinstance(raw_embedding, dict):
            raise InvalidEmbeddingResponseError(f"{prefix} is not a valid object.")
        values = raw_embedding.get("values")
        if not isinstance(values, list):
            raise InvalidEmbeddingResponseError(f"{prefix} is missing vector values.")
        if len(values) != self.dimension:
            raise InvalidEmbeddingResponseError(
                f"{prefix} returned {len(values)} dimensions; expected {self.dimension}."
            )

        validated: list[float] = []
        for pos, value in enumerate(values):
            if isinstance(value, bool) or not isinstance(value, (int, float)):
                raise InvalidEmbeddingResponseError(
                    f"{prefix} contains non-numeric entry at coordinate {pos}."
                )
            fval = float(value)
            if not math.isfinite(fval):
                raise InvalidEmbeddingResponseError(
                    f"{prefix} contains non-finite float at coordinate {pos}."
                )
            validated.append(fval)
        return validated

    async def embed_documents(self, texts: Sequence[str]) -> list[list[float]]:
        """Generate RETRIEVAL_DOCUMENT embeddings in batches."""
        if not texts:
            return []

        cleaned: list[str] = []
        for idx, text in enumerate(texts):
            if not isinstance(text, str) or not text.strip():
                raise ValueError(f"Document text at index {idx} cannot be empty.")
            cleaned.append(text)

        all_vectors: list[list[float]] = []
        model_resource = (
            self.model_name
            if self.model_name.startswith("models/")
            else f"models/{self.model_name}"
        )

        for start in range(0, len(cleaned), self.batch_size):
            batch = cleaned[start : start + self.batch_size]
            payload = {
                "requests": [
                    {
                        "model": model_resource,
                        "content": {"parts": [{"text": chunk}]},
                        "taskType": "RETRIEVAL_DOCUMENT",
                        "outputDimensionality": self.dimension,
                    }
                    for chunk in batch
                ]
            }
            data = await post_gemini_json(
                path=f"/models/{self.model_name}:batchEmbedContents",
                api_key=self._api_key,
                payload=payload,
                timeout_seconds=self.timeout_seconds,
                base_url=self.base_url,
                client=self._client,
            )

            embeddings = data.get("embeddings")
            if not isinstance(embeddings, list):
                raise InvalidEmbeddingResponseError(
                    "Gemini batchEmbedContents response is missing 'embeddings' list."
                )
            if len(embeddings) != len(batch):
                raise InvalidEmbeddingResponseError(
                    f"Gemini batchEmbedContents returned {len(embeddings)} embeddings for batch size {len(batch)}."
                )

            for idx, item in enumerate(embeddings):
                all_vectors.append(self._validate_vector(item, index=start + idx))

        return all_vectors

    async def embed_query(self, text: str) -> list[float]:
        """Generate a RETRIEVAL_QUERY embedding for user search."""
        if not isinstance(text, str) or not text.strip():
            raise ValueError("Query text cannot be empty.")

        payload = {
            "content": {"parts": [{"text": text}]},
            "taskType": "RETRIEVAL_QUERY",
            "outputDimensionality": self.dimension,
        }
        data = await post_gemini_json(
            path=f"/models/{self.model_name}:embedContent",
            api_key=self._api_key,
            payload=payload,
            timeout_seconds=self.timeout_seconds,
            base_url=self.base_url,
            client=self._client,
        )
        return self._validate_vector(data.get("embedding"))
