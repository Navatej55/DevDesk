"use client";

import { useEffect, useRef, useState } from "react";

import { ragApi } from "@/features/ai-assistant/api/rag";
import type {
  ChatMessage,
  ChatScopeSummary,
} from "@/features/ai-assistant/types/ai";
import { ApiRequestError } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";
import type { Project } from "@/types/api";

export const MIN_QUESTION_LENGTH = 3;
export const MAX_QUESTION_LENGTH = 2000;

function makeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `msg-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function resolveScopeSummary(
  projectId: string | null,
  projects: Project[],
): ChatScopeSummary {
  if (!projectId) {
    return { projectId: null, label: "Entire workspace" };
  }
  const match = projects.find((p) => p.id === projectId);
  if (!match) {
    return { projectId: null, label: "Entire workspace" };
  }
  return { projectId: match.id, label: `${match.key} — ${match.name}` };
}

export function validateQuestionText(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length < MIN_QUESTION_LENGTH) {
    return `Enter at least ${MIN_QUESTION_LENGTH} non-whitespace characters.`;
  }
  if (trimmed.length > MAX_QUESTION_LENGTH) {
    return `Question must be under ${MAX_QUESTION_LENGTH} characters.`;
  }
  return null;
}

export function useRagChat(orgId: string, projects: Project[]) {
  const token = useAuthStore((s) => s.token);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    null,
  );
  const [isAsking, setIsAsking] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const sessionTokenRef = useRef<number>(0);

  // Cancel any in-flight request when leaving/unmounting (including workspace switch via key={orgId}).
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const effectiveScope = resolveScopeSummary(selectedProjectId, projects);

  const askQuestion = async (
    rawQuestion: string,
    overrideProjectId?: string | null,
  ): Promise<boolean> => {
    if (isAsking || !token || !orgId) {
      return false;
    }

    const cleaned = rawQuestion.trim();
    if (validateQuestionText(cleaned)) {
      return false;
    }

    const targetProjectId =
      overrideProjectId !== undefined
        ? overrideProjectId
        : effectiveScope.projectId;
    const msgScope = resolveScopeSummary(targetProjectId, projects);
    const requestSessionToken = sessionTokenRef.current;

    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;

    const userMessageId = makeId();
    const assistantMessageId = makeId();
    const nowIso = new Date().toISOString();

    const userMsg: ChatMessage = {
      id: userMessageId,
      role: "user",
      content: cleaned,
      createdAt: nowIso,
      scope: msgScope,
      status: "complete",
    };
    const loadingMsg: ChatMessage = {
      id: assistantMessageId,
      role: "assistant",
      content: "",
      createdAt: nowIso,
      scope: msgScope,
      status: "loading",
    };

    setIsAsking(true);
    setMessages((prev) => [...prev, userMsg, loadingMsg]);

    try {
      const result = await ragApi.askQuestion(
        token,
        orgId,
        {
          question: cleaned,
          project_id: msgScope.projectId,
        },
        { signal: controller.signal },
      );

      if (
        controller.signal.aborted ||
        sessionTokenRef.current !== requestSessionToken
      ) {
        return false;
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMessageId
            ? {
                ...m,
                content: result.answer,
                status: "complete",
                grounded: result.grounded,
                insufficientEvidence: result.insufficient_evidence,
                citations: result.citations,
                model: result.model,
                provider: result.provider,
                retrievedChunkCount: result.retrieved_chunk_count,
              }
            : m,
        ),
      );
      return true;
    } catch (err) {
      if (
        controller.signal.aborted ||
        sessionTokenRef.current !== requestSessionToken
      ) {
        return false;
      }
      const errorMessage =
        err instanceof ApiRequestError
          ? err.message
          : "Unable to get a response from AI Assistant. Please try again.";

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMessageId
            ? {
                ...m,
                status: "error",
                errorMessage,
                retryQuestion: cleaned,
                retryProjectId: msgScope.projectId,
              }
            : m,
        ),
      );
      return false;
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (sessionTokenRef.current === requestSessionToken) {
        setIsAsking(false);
      }
    }
  };

  const retryFailedMessage = async (message: ChatMessage) => {
    if (isAsking || !message.retryQuestion || !token || !orgId) return;

    const retryText = message.retryQuestion;
    const retryProjId = message.retryProjectId ?? null;
    const msgScope = resolveScopeSummary(retryProjId, projects);
    const requestSessionToken = sessionTokenRef.current;

    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;

    setIsAsking(true);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === message.id
          ? {
              ...m,
              status: "loading",
              errorMessage: undefined,
            }
          : m,
      ),
    );

    try {
      const result = await ragApi.askQuestion(
        token,
        orgId,
        {
          question: retryText,
          project_id: msgScope.projectId,
        },
        { signal: controller.signal },
      );

      if (
        controller.signal.aborted ||
        sessionTokenRef.current !== requestSessionToken
      ) {
        return;
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === message.id
            ? {
                ...m,
                content: result.answer,
                status: "complete",
                grounded: result.grounded,
                insufficientEvidence: result.insufficient_evidence,
                citations: result.citations,
                model: result.model,
                provider: result.provider,
                retrievedChunkCount: result.retrieved_chunk_count,
                errorMessage: undefined,
              }
            : m,
        ),
      );
    } catch (err) {
      if (
        controller.signal.aborted ||
        sessionTokenRef.current !== requestSessionToken
      ) {
        return;
      }
      const errorMessage =
        err instanceof ApiRequestError
          ? err.message
          : "Unable to get a response from AI Assistant. Please try again.";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === message.id
            ? {
                ...m,
                status: "error",
                errorMessage,
              }
            : m,
        ),
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (sessionTokenRef.current === requestSessionToken) {
        setIsAsking(false);
      }
    }
  };

  const clearConversation = () => {
    sessionTokenRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setIsAsking(false);
    setMessages([]);
  };

  return {
    messages,
    selectedProjectId: effectiveScope.projectId,
    selectedScopeLabel: effectiveScope.label,
    setSelectedProjectId,
    isAsking,
    askQuestion,
    retryFailedMessage,
    clearConversation,
  };
}
