class AIError(RuntimeError):
    """Base exception for AI provider configuration and execution errors."""


class AIConfigurationError(AIError):
    """Raised when required AI provider settings or keys are invalid or missing."""


class AIProviderError(AIError):
    """Raised when an upstream LLM or embedding provider call fails."""

    def __init__(self, message: str, *, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


class AIRateLimitError(AIProviderError):
    """Raised when the upstream AI provider throttles requests (HTTP 429)."""

    def __init__(
        self,
        message: str = "AI provider rate limit exceeded.",
        *,
        retry_after: int | None = None,
    ) -> None:
        super().__init__(message, status_code=429)
        self.retry_after = retry_after


class AITimeoutError(AIProviderError):
    """Raised when an upstream AI provider request exceeds its configured timeout."""


class InvalidEmbeddingResponseError(AIProviderError):
    """Raised when an embedding response violates count, finiteness, or dimension guarantees."""
