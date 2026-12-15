import { apiFetch } from "@/lib/api-client";
import type {
  AskQuestionRequest,
  AskQuestionResponse,
} from "@/features/ai-assistant/types/ai";

export const ragApi = {
  askQuestion: (
    token: string,
    orgId: string,
    payload: AskQuestionRequest,
    options?: { signal?: AbortSignal },
  ) =>
    apiFetch<AskQuestionResponse>(`/orgs/${orgId}/ai/ask`, {
      method: "POST",
      token,
      body: payload,
      signal: options?.signal,
    }),
};
