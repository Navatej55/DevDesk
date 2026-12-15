from typing import Any

import httpx

from app.services.ai.exceptions import AIConfigurationError, AIProviderError
from app.services.ai.gemini_client import DEFAULT_GEMINI_BASE_URL, post_gemini_json
from app.services.ai.interfaces import LLMResponse


class GeminiLLMProvider:
    """Google Gemini text generation provider using gemini-2.5-flash."""

    provider_name = "gemini"

    def __init__(
        self,
        *,
        api_key: str,
        model: str = "gemini-2.5-flash",
        default_temperature: float = 0.2,
        default_max_output_tokens: int = 1024,
        timeout_seconds: float = 30.0,
        base_url: str = DEFAULT_GEMINI_BASE_URL,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        if not api_key or not api_key.strip():
            raise AIConfigurationError("Gemini LLM API key is required.")
        if not model or not model.strip():
            raise AIConfigurationError("Gemini LLM model name is required.")

        self._api_key = api_key.strip()
        self.model_name = model.strip()
        self.default_temperature = default_temperature
        self.default_max_output_tokens = default_max_output_tokens
        self.timeout_seconds = timeout_seconds
        self.base_url = base_url
        self._client = client

    async def generate_answer(
        self,
        *,
        prompt: str,
        system_instruction: str | None = None,
        temperature: float | None = None,
        max_output_tokens: int | None = None,
    ) -> LLMResponse:
        """Generate a structured response using Gemini generateContent."""
        if not isinstance(prompt, str) or not prompt.strip():
            raise ValueError("Prompt cannot be empty.")

        resolved_temp = (
            temperature if temperature is not None else self.default_temperature
        )
        resolved_tokens = (
            max_output_tokens
            if max_output_tokens is not None
            else self.default_max_output_tokens
        )

        payload: dict[str, Any] = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {
                "temperature": resolved_temp,
                "maxOutputTokens": resolved_tokens,
            },
        }
        if system_instruction and system_instruction.strip():
            payload["systemInstruction"] = {
                "parts": [{"text": system_instruction.strip()}]
            }

        data = await post_gemini_json(
            path=f"/models/{self.model_name}:generateContent",
            api_key=self._api_key,
            payload=payload,
            timeout_seconds=self.timeout_seconds,
            base_url=self.base_url,
            client=self._client,
        )

        candidates = data.get("candidates")
        if not isinstance(candidates, list) or not candidates:
            feedback = data.get("promptFeedback")
            block_reason = (
                feedback.get("blockReason") if isinstance(feedback, dict) else None
            )
            detail = (
                f"Gemini returned no candidates (blockReason={block_reason})."
                if block_reason
                else "Gemini returned no candidates."
            )
            raise AIProviderError(detail)

        first = candidates[0]
        if not isinstance(first, dict):
            raise AIProviderError("Gemini returned a malformed candidate object.")

        finish_reason = (
            first.get("finishReason")
            if isinstance(first.get("finishReason"), str)
            else None
        )
        content = first.get("content")
        parts = content.get("parts") if isinstance(content, dict) else None
        text_segments: list[str] = []
        if isinstance(parts, list):
            for part in parts:
                if isinstance(part, dict) and isinstance(part.get("text"), str):
                    text_segments.append(part["text"])

        combined_text = "".join(text_segments).strip()
        if not combined_text:
            raise AIProviderError(
                f"Gemini returned empty text output (finishReason={finish_reason})."
            )

        usage = data.get("usageMetadata")
        prompt_tokens = (
            usage.get("promptTokenCount")
            if isinstance(usage, dict) and isinstance(usage.get("promptTokenCount"), int)
            else None
        )
        completion_tokens = (
            usage.get("candidatesTokenCount")
            if isinstance(usage, dict) and isinstance(usage.get("candidatesTokenCount"), int)
            else None
        )
        total_tokens = (
            usage.get("totalTokenCount")
            if isinstance(usage, dict) and isinstance(usage.get("totalTokenCount"), int)
            else None
        )

        return LLMResponse(
            text=combined_text,
            provider=self.provider_name,
            model=self.model_name,
            finish_reason=finish_reason,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=total_tokens,
        )
