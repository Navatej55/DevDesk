from functools import lru_cache
from pathlib import Path
from typing import List, Literal

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.models.document import DEFAULT_EMBEDDING_DIMENSION

_ROOT_ENV_FILE = Path(__file__).resolve().parents[3] / ".env"
_DEFAULT_SECRET_KEY = "change_me_generate_a_long_random_string"
_PROVIDER_ALIASES: dict[str, str] = {
    "gemini": "gemini",
    "google_gemini": "gemini",
    "google-gemini": "gemini",
}
_SUPPORTED_AI_PROVIDERS: set[str] = {"gemini"}
_PLACEHOLDER_AI_KEYS: set[str] = {
    "your_llm_api_key_here",
    "your_gemini_api_key_here",
    "your_embedding_api_key_here",
}


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    APP_NAME: str = "DevDesk"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"

    # Database
    DATABASE_URL: str = (
        "postgresql+asyncpg://devdesk:change_me_in_local_env@localhost:5432/devdesk"
    )

    # Redis
    REDIS_URL: str = "redis://localhost:6379/0"
    AUTH_FAIL_CLOSED_ON_REDIS_ERROR: bool = False

    # Security / CORS
    SECRET_KEY: str = _DEFAULT_SECRET_KEY
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    REFRESH_COOKIE_NAME: str = "devdesk_refresh_token"
    SESSION_HINT_COOKIE_NAME: str = "devdesk_has_session"
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: Literal["lax", "strict", "none"] = "lax"
    INVITATION_EXPIRE_DAYS: int = 7
    FRONTEND_BASE_URL: str = "http://localhost:3000"
    BACKEND_CORS_ORIGINS: List[str] = ["http://localhost:3000"]

    # Auth Rate Limiting
    RATE_LIMIT_ENABLED: bool = True
    AUTH_LOGIN_RATE_LIMIT: int = 15
    AUTH_REGISTER_RATE_LIMIT: int = 30
    AUTH_REFRESH_RATE_LIMIT: int = 60
    AUTH_RATE_LIMIT_WINDOW_SECONDS: int = 60

    # Object Storage (AWS S3 / S3-compatible)
    S3_ENDPOINT_URL: str | None = None
    S3_ACCESS_KEY_ID: str | None = None
    S3_SECRET_ACCESS_KEY: str | None = None
    S3_BUCKET_NAME: str = "devdesk-docs"
    S3_REGION: str = "ap-south-1"
    S3_PRESIGNED_URL_EXPIRE_SECONDS: int = 300

    # Generative AI & Document Processing (Phase 4)
    LLM_PROVIDER: str = "gemini"
    LLM_API_KEY: str | None = None
    LLM_MODEL: str = "gemini-2.5-flash"
    LLM_TEMPERATURE: float = 0.2
    LLM_MAX_OUTPUT_TOKENS: int = 1024
    LLM_TIMEOUT_SECONDS: float = 30.0

    EMBEDDING_PROVIDER: str = "gemini"
    EMBEDDING_API_KEY: str | None = None
    EMBEDDING_MODEL: str = "gemini-embedding-2"
    EMBEDDING_DIMENSION: int = DEFAULT_EMBEDDING_DIMENSION
    EMBEDDING_BATCH_SIZE: int = 32
    EMBEDDING_TIMEOUT_SECONDS: float = 30.0

    MAX_DOCUMENT_SIZE_MB: int = 20

    # Celery Worker & Document Processing (Module 4B)
    CELERY_BROKER_URL: str | None = None
    CELERY_RESULT_BACKEND: str | None = None
    CELERY_TASK_SOFT_TIME_LIMIT_SECONDS: int = 240
    CELERY_TASK_TIME_LIMIT_SECONDS: int = 300
    CELERY_TASK_MAX_RETRIES: int = 3
    CELERY_TASK_RETRY_BACKOFF_MAX_SECONDS: int = 120
    DOCUMENT_PROCESSING_LEASE_SECONDS: int = 360
    DOCUMENT_DISPATCH_RECOVERY_AGE_SECONDS: int = 15

    # Hybrid Retrieval & RAG Q&A (Module 4C)
    RAG_TOP_K: int = 6
    RAG_VECTOR_CANDIDATES: int = 20
    RAG_FTS_CANDIDATES: int = 20
    RAG_MIN_VECTOR_SIMILARITY: float = 0.25
    RAG_RRF_K: int = 60
    RAG_MAX_CONTEXT_CHARS: int = 12000

    def resolve_celery_broker_url(self) -> str:
        """Return explicit CELERY_BROKER_URL or fall back cleanly to REDIS_URL."""
        return (self.CELERY_BROKER_URL or self.REDIS_URL).strip()

    def resolve_celery_result_backend(self) -> str:
        """Return explicit CELERY_RESULT_BACKEND or fall back cleanly to REDIS_URL."""
        return (self.CELERY_RESULT_BACKEND or self.REDIS_URL).strip()

    @property
    def max_document_size_bytes(self) -> int:
        """Maximum allowed upload document size in bytes."""
        return self.MAX_DOCUMENT_SIZE_MB * 1024 * 1024

    def resolve_llm_api_key(self) -> str:
        """Return configured LLM API key or raise ValueError without leaking secrets."""
        key = (self.LLM_API_KEY or "").strip()
        if not key or key in _PLACEHOLDER_AI_KEYS:
            raise ValueError(
                "LLM_API_KEY is missing or still set to a placeholder value."
            )
        return key

    def resolve_embedding_api_key(self) -> str:
        """Return EMBEDDING_API_KEY, falling back cleanly to LLM_API_KEY."""
        key = (self.EMBEDDING_API_KEY or self.LLM_API_KEY or "").strip()
        if not key or key in _PLACEHOLDER_AI_KEYS:
            raise ValueError(
                "EMBEDDING_API_KEY (or LLM_API_KEY fallback) is missing or still set to a placeholder value."
            )
        return key

    @field_validator("BACKEND_CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: str | List[str]) -> List[str]:
        if isinstance(v, str) and not v.startswith("["):
            return [origin.strip() for origin in v.split(",") if origin.strip()]
        return v  # type: ignore[return-value]

    @field_validator(
        "S3_ENDPOINT_URL",
        "S3_ACCESS_KEY_ID",
        "S3_SECRET_ACCESS_KEY",
        "LLM_API_KEY",
        "EMBEDDING_API_KEY",
        "CELERY_BROKER_URL",
        "CELERY_RESULT_BACKEND",
        mode="before",
    )
    @classmethod
    def empty_str_to_none(cls, v: str | None) -> str | None:
        """Convert blank environment variable values to None for optional fields."""
        if isinstance(v, str):
            stripped = v.strip()
            return stripped or None
        return v

    @field_validator("S3_BUCKET_NAME", "S3_REGION", "LLM_MODEL", "EMBEDDING_MODEL", mode="before")
    @classmethod
    def strip_required_strings(cls, v: str) -> str:
        if isinstance(v, str):
            return v.strip()
        return v

    @field_validator("LLM_PROVIDER", "EMBEDDING_PROVIDER", mode="before")
    @classmethod
    def normalize_ai_provider(cls, v: str | None) -> str:
        """Normalize provider names and validate supported AI backends."""
        raw = (v or "gemini").strip().lower() if isinstance(v, str) or v is None else str(v)
        normalized = _PROVIDER_ALIASES.get(raw, raw)
        if normalized not in _SUPPORTED_AI_PROVIDERS:
            supported = ", ".join(sorted(_SUPPORTED_AI_PROVIDERS))
            raise ValueError(
                f"Unsupported AI provider '{v}'. Supported providers: {supported}."
            )
        return normalized

    @model_validator(mode="after")
    def validate_ai_configuration(self) -> "Settings":
        """Validate AI limits and ensure embedding dimension matches the pgvector schema."""
        if self.EMBEDDING_DIMENSION != DEFAULT_EMBEDDING_DIMENSION:
            raise ValueError(
                f"EMBEDDING_DIMENSION must be {DEFAULT_EMBEDDING_DIMENSION} to match document_chunks.embedding vector({DEFAULT_EMBEDDING_DIMENSION})."
            )
        if not self.LLM_MODEL:
            raise ValueError("LLM_MODEL cannot be empty.")
        if not self.EMBEDDING_MODEL:
            raise ValueError("EMBEDDING_MODEL cannot be empty.")
        if not (0.0 <= self.LLM_TEMPERATURE <= 2.0):
            raise ValueError("LLM_TEMPERATURE must be between 0.0 and 2.0.")
        if self.LLM_MAX_OUTPUT_TOKENS < 1:
            raise ValueError("LLM_MAX_OUTPUT_TOKENS must be at least 1.")
        if self.LLM_TIMEOUT_SECONDS <= 0 or self.EMBEDDING_TIMEOUT_SECONDS <= 0:
            raise ValueError("AI provider timeouts must be positive.")
        if not (1 <= self.EMBEDDING_BATCH_SIZE <= 100):
            raise ValueError("EMBEDDING_BATCH_SIZE must be between 1 and 100.")
        if not (1 <= self.MAX_DOCUMENT_SIZE_MB <= 100):
            raise ValueError("MAX_DOCUMENT_SIZE_MB must be between 1 and 100.")
        if (
            self.CELERY_TASK_SOFT_TIME_LIMIT_SECONDS < 10
            or self.CELERY_TASK_TIME_LIMIT_SECONDS
            <= self.CELERY_TASK_SOFT_TIME_LIMIT_SECONDS
        ):
            raise ValueError(
                "CELERY_TASK_TIME_LIMIT_SECONDS must exceed CELERY_TASK_SOFT_TIME_LIMIT_SECONDS (>= 10)."
            )
        if self.DOCUMENT_PROCESSING_LEASE_SECONDS < self.CELERY_TASK_TIME_LIMIT_SECONDS:
            raise ValueError(
                "DOCUMENT_PROCESSING_LEASE_SECONDS must be >= CELERY_TASK_TIME_LIMIT_SECONDS so an active task lease does not expire mid-run."
            )
        if self.CELERY_TASK_MAX_RETRIES < 0:
            raise ValueError("CELERY_TASK_MAX_RETRIES cannot be negative.")
        if self.DOCUMENT_DISPATCH_RECOVERY_AGE_SECONDS < 1:
            raise ValueError("DOCUMENT_DISPATCH_RECOVERY_AGE_SECONDS must be at least 1.")
        if self.RAG_TOP_K < 1 or self.RAG_VECTOR_CANDIDATES < 1 or self.RAG_FTS_CANDIDATES < 1:
            raise ValueError("RAG retrieval limits (top_k and candidate counts) must be at least 1.")
        if not (0.0 <= self.RAG_MIN_VECTOR_SIMILARITY <= 1.0):
            raise ValueError("RAG_MIN_VECTOR_SIMILARITY must be between 0.0 and 1.0.")
        if self.RAG_RRF_K < 1:
            raise ValueError("RAG_RRF_K must be at least 1.")
        if self.RAG_MAX_CONTEXT_CHARS < 500:
            raise ValueError("RAG_MAX_CONTEXT_CHARS must be at least 500.")
        return self

    @model_validator(mode="after")
    def validate_production_safety(self) -> "Settings":
        """Fail fast at startup if production uses unsafe placeholder secrets or cookies."""
        if self.ENVIRONMENT.lower() == "production":
            if (
                self.SECRET_KEY == _DEFAULT_SECRET_KEY
                or len(self.SECRET_KEY.strip()) < 32
            ):
                raise ValueError(
                    "In production, SECRET_KEY must be set to a random string of at least 32 characters."
                )
            if not self.COOKIE_SECURE:
                raise ValueError(
                    "In production, COOKIE_SECURE must be True so refresh cookies are only sent over HTTPS."
                )
        return self

    model_config = SettingsConfigDict(
        env_file=(str(_ROOT_ENV_FILE), ".env"),
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
