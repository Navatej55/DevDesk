import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.services.ai import (
    AIConfigurationError,
    GeminiEmbeddingProvider,
    GeminiLLMProvider,
    get_embedding_provider,
    get_llm_provider,
)


def test_ai_settings_defaults_and_valid_provider_config() -> None:
    """Default AI configuration matches verified Gemini models and 1536 dimension."""
    settings = Settings(
        _env_file=None,
        LLM_API_KEY="test-gemini-key",
    )
    assert settings.LLM_PROVIDER == "gemini"
    assert settings.EMBEDDING_PROVIDER == "gemini"
    assert settings.LLM_MODEL == "gemini-2.5-flash"
    assert settings.EMBEDDING_MODEL == "gemini-embedding-2"
    assert settings.EMBEDDING_DIMENSION == 1536
    assert settings.MAX_DOCUMENT_SIZE_MB == 20
    assert settings.max_document_size_bytes == 20 * 1024 * 1024
    assert settings.resolve_llm_api_key() == "test-gemini-key"
    assert settings.resolve_embedding_api_key() == "test-gemini-key"

    emb = get_embedding_provider(settings)
    llm = get_llm_provider(settings)
    assert isinstance(emb, GeminiEmbeddingProvider)
    assert isinstance(llm, GeminiLLMProvider)
    assert emb.dimension == 1536
    assert emb.model_name == "gemini-embedding-2"
    assert llm.model_name == "gemini-2.5-flash"


def test_ai_settings_provider_alias_and_separate_embedding_key() -> None:
    """google_gemini alias normalizes cleanly and EMBEDDING_API_KEY overrides LLM_API_KEY."""
    settings = Settings(
        _env_file=None,
        LLM_PROVIDER="google_gemini",
        EMBEDDING_PROVIDER="google_gemini",
        LLM_API_KEY="llm-key",
        EMBEDDING_API_KEY="embed-key",
    )
    assert settings.LLM_PROVIDER == "gemini"
    assert settings.EMBEDDING_PROVIDER == "gemini"
    assert settings.resolve_llm_api_key() == "llm-key"
    assert settings.resolve_embedding_api_key() == "embed-key"


def test_ai_settings_missing_or_placeholder_api_key_raises() -> None:
    """Missing or placeholder keys fail clearly when resolving AI providers."""
    empty_settings = Settings(_env_file=None, LLM_API_KEY="", EMBEDDING_API_KEY="")
    with pytest.raises(AIConfigurationError, match="LLM_API_KEY"):
        get_llm_provider(empty_settings)
    with pytest.raises(AIConfigurationError, match="EMBEDDING_API_KEY"):
        get_embedding_provider(empty_settings)

    placeholder_settings = Settings(
        _env_file=None,
        LLM_API_KEY="your_llm_api_key_here",
    )
    with pytest.raises(AIConfigurationError):
        get_llm_provider(placeholder_settings)
    with pytest.raises(AIConfigurationError):
        get_embedding_provider(placeholder_settings)


def test_ai_settings_rejects_invalid_embedding_dimension_or_provider() -> None:
    """Embedding dimension must match document_chunks vector(1536) schema."""
    with pytest.raises(ValidationError, match="1536"):
        Settings(_env_file=None, EMBEDDING_DIMENSION=768)

    with pytest.raises(ValidationError, match="Unsupported AI provider"):
        Settings(_env_file=None, EMBEDDING_PROVIDER="unknown-provider")

    with pytest.raises(ValidationError, match="MAX_DOCUMENT_SIZE_MB"):
        Settings(_env_file=None, MAX_DOCUMENT_SIZE_MB=0)
