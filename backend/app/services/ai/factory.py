import httpx

from app.core.config import Settings, get_settings
from app.services.ai.embeddings.gemini import GeminiEmbeddingProvider
from app.services.ai.exceptions import AIConfigurationError
from app.services.ai.interfaces import EmbeddingProvider, LLMProvider
from app.services.ai.llm.gemini import GeminiLLMProvider


def get_embedding_provider(
    settings: Settings | None = None,
    *,
    client: httpx.AsyncClient | None = None,
) -> EmbeddingProvider:
    """Instantiate the configured provider-independent EmbeddingProvider."""
    cfg = settings or get_settings()
    try:
        api_key = cfg.resolve_embedding_api_key()
    except ValueError as exc:
        raise AIConfigurationError(str(exc)) from exc

    if cfg.EMBEDDING_PROVIDER == "gemini":
        return GeminiEmbeddingProvider(
            api_key=api_key,
            model=cfg.EMBEDDING_MODEL,
            dimension=cfg.EMBEDDING_DIMENSION,
            batch_size=cfg.EMBEDDING_BATCH_SIZE,
            timeout_seconds=cfg.EMBEDDING_TIMEOUT_SECONDS,
            client=client,
        )

    raise AIConfigurationError(
        f"Unsupported EMBEDDING_PROVIDER '{cfg.EMBEDDING_PROVIDER}'."
    )


def get_llm_provider(
    settings: Settings | None = None,
    *,
    client: httpx.AsyncClient | None = None,
) -> LLMProvider:
    """Instantiate the configured provider-independent LLMProvider."""
    cfg = settings or get_settings()
    try:
        api_key = cfg.resolve_llm_api_key()
    except ValueError as exc:
        raise AIConfigurationError(str(exc)) from exc

    if cfg.LLM_PROVIDER == "gemini":
        return GeminiLLMProvider(
            api_key=api_key,
            model=cfg.LLM_MODEL,
            default_temperature=cfg.LLM_TEMPERATURE,
            default_max_output_tokens=cfg.LLM_MAX_OUTPUT_TOKENS,
            timeout_seconds=cfg.LLM_TIMEOUT_SECONDS,
            client=client,
        )

    raise AIConfigurationError(f"Unsupported LLM_PROVIDER '{cfg.LLM_PROVIDER}'.")
