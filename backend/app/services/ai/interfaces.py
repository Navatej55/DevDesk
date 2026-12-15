from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal, Protocol, runtime_checkable

EmbeddingTaskType = Literal["RETRIEVAL_DOCUMENT", "RETRIEVAL_QUERY"]


@dataclass(frozen=True)
class LLMResponse:
    """Structured response returned by an LLMProvider."""

    text: str
    provider: str
    model: str
    finish_reason: str | None = None
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    total_tokens: int | None = None


@runtime_checkable
class EmbeddingProvider(Protocol):
    """Provider-independent contract for generating text embeddings."""

    provider_name: str
    model_name: str
    dimension: int

    async def embed_documents(self, texts: Sequence[str]) -> list[list[float]]:
        """Generate retrieval-document embeddings for a sequence of texts."""
        ...

    async def embed_query(self, text: str) -> list[float]:
        """Generate a retrieval-query embedding for a single search query."""
        ...


@runtime_checkable
class LLMProvider(Protocol):
    """Provider-independent contract for text generation / answering."""

    provider_name: str
    model_name: str

    async def generate_answer(
        self,
        *,
        prompt: str,
        system_instruction: str | None = None,
        temperature: float | None = None,
        max_output_tokens: int | None = None,
    ) -> LLMResponse:
        """Generate a structured answer from a prompt and optional system guidance."""
        ...
