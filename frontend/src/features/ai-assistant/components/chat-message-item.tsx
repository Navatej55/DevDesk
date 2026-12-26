"use client";

import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  RefreshCw,
  User as UserIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CitationList } from "@/features/ai-assistant/components/citation-list";
import { MarkdownContent } from "@/features/ai-assistant/components/markdown-content";
import type { ChatMessage } from "@/features/ai-assistant/types/ai";

interface ChatMessageItemProps {
  message: ChatMessage;
  onRetry?: (message: ChatMessage) => void;
  disableRetry?: boolean;
}

export function ChatMessageItem({
  message,
  onRetry,
  disableRetry = false,
}: ChatMessageItemProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyResponse = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted browser contexts
    }
  };

  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-2xl space-y-1.5 rounded-lg border border-border bg-secondary/75 px-4 py-3 text-[13px]">
          <div className="flex items-center justify-end gap-2 text-[11px] text-muted-foreground">
            <Badge
              variant="outline"
              className="h-4 rounded-md bg-card px-1.5 font-mono text-[10px] font-normal"
            >
              {message.scope.label}
            </Badge>
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              You
              <UserIcon className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
            </span>
          </div>
          <p className="leading-relaxed whitespace-pre-wrap text-foreground">
            {message.content}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3">
      <div
        aria-hidden="true"
        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-brand-border bg-brand-soft text-brand"
      >
        <Bot className="h-4 w-4" />
      </div>

      <div className="min-w-0 flex-1 space-y-3 rounded-lg border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-foreground">
              DevDesk Assistant
            </span>
            <Badge
              variant="outline"
              className="h-4 rounded-md px-1.5 font-mono text-[10px] font-normal"
            >
              {message.scope.label}
            </Badge>

            {message.status === "complete" && message.grounded ? (
              <Badge
                variant="success"
                className="h-4 gap-1 rounded-md px-1.5 text-[10px] font-medium"
              >
                <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                Grounded
              </Badge>
            ) : null}

            {message.status === "complete" && message.insufficientEvidence ? (
              <Badge
                variant="warning"
                className="h-4 gap-1 rounded-md px-1.5 text-[10px] font-medium"
              >
                <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                Insufficient evidence
              </Badge>
            ) : null}
          </div>

          {message.status === "complete" ? (
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
              {typeof message.retrievedChunkCount === "number" ? (
                <span className="tabular-nums">
                  {message.retrievedChunkCount}{" "}
                  {message.retrievedChunkCount === 1 ? "chunk" : "chunks"}{" "}
                  retrieved
                </span>
              ) : null}
              {message.model ? (
                <span className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[10px]">
                  {message.model}
                </span>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Copy response"
                title="Copy response"
                onClick={() => void handleCopyResponse()}
                className="text-muted-foreground hover:text-foreground"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-status-done" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3" aria-hidden="true" />
                )}
              </Button>
            </div>
          ) : null}
        </div>

        {message.status === "loading" ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 py-2 text-xs text-muted-foreground"
          >
            <Loader2 className="h-4 w-4 animate-spin text-brand" />
            <span>
              Searching indexed documentation and verifying citations…
            </span>
          </div>
        ) : message.status === "error" ? (
          <div
            role="alert"
            className="space-y-3 rounded-md border border-priority-urgent-border bg-priority-urgent-soft p-3 text-xs text-priority-urgent"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-medium">Could not complete AI request</p>
                <p>{message.errorMessage}</p>
              </div>
            </div>
            {onRetry && message.retryQuestion ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disableRetry}
                onClick={() => onRetry(message)}
                className="h-7 bg-card text-xs text-foreground"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Retry question
              </Button>
            ) : null}
          </div>
        ) : message.insufficientEvidence ? (
          <div className="space-y-3">
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-md border border-status-progress-border bg-status-progress-soft p-3 text-xs text-status-progress"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p className="font-semibold">
                  Not enough verified workspace documentation
                </p>
                <p className="leading-relaxed text-status-progress/90">
                  DevDesk refused to guess because the available indexed
                  documents for{" "}
                  <span className="font-medium">{message.scope.label}</span> do
                  not contain enough evidence to answer this confidently.
                </p>
              </div>
            </div>
            <MarkdownContent content={message.content} />
          </div>
        ) : (
          <>
            <MarkdownContent content={message.content} />
            <CitationList citations={message.citations ?? []} />
          </>
        )}
      </div>
    </div>
  );
}
