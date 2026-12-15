"use client";

import {
  AlertCircle,
  AlertTriangle,
  Bot,
  CheckCircle2,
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
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-2xl space-y-1 rounded-lg border bg-primary/10 px-4 py-3 text-sm dark:bg-primary/15">
          <div className="flex items-center justify-end gap-2 text-[11px] text-muted-foreground">
            <Badge variant="outline" className="h-4 px-1.5 text-[10px] font-normal">
              {message.scope.label}
            </Badge>
            <span className="inline-flex items-center gap-1 font-medium text-foreground/80">
              You
              <UserIcon className="h-3 w-3" aria-hidden="true" />
            </span>
          </div>
          <p className="whitespace-pre-wrap leading-relaxed text-foreground">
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
        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border bg-muted text-foreground"
      >
        <Bot className="h-4 w-4" />
      </div>

      <div className="min-w-0 flex-1 space-y-2.5 rounded-lg border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold">DevDesk Assistant</span>
            <Badge variant="outline" className="h-4 px-1.5 text-[10px] font-normal">
              {message.scope.label}
            </Badge>

            {message.status === "complete" && message.grounded ? (
              <Badge
                variant="outline"
                className="h-4 gap-1 border-emerald-500/30 bg-emerald-500/10 px-1.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300"
              >
                <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                Grounded
              </Badge>
            ) : null}

            {message.status === "complete" && message.insufficientEvidence ? (
              <Badge
                variant="outline"
                className="h-4 gap-1 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] font-medium text-amber-700 dark:text-amber-300"
              >
                <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                Insufficient evidence
              </Badge>
            ) : null}
          </div>

          {message.status === "complete" ? (
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
              {typeof message.retrievedChunkCount === "number" ? (
                <span>
                  {message.retrievedChunkCount}{" "}
                  {message.retrievedChunkCount === 1 ? "chunk" : "chunks"}{" "}
                  retrieved
                </span>
              ) : null}
              {message.model ? (
                <span className="font-mono">{message.model}</span>
              ) : null}
            </div>
          ) : null}
        </div>

        {message.status === "loading" ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 py-2 text-xs text-muted-foreground"
          >
            <Loader2 className="h-4 w-4 animate-spin text-foreground" />
            <span>
              Searching indexed documentation and verifying citations…
            </span>
          </div>
        ) : message.status === "error" ? (
          <div
            role="alert"
            className="space-y-3 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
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
                className="h-7 bg-background text-xs text-foreground"
              >
                <RefreshCw className="mr-1.5 h-3 w-3" />
                Retry question
              </Button>
            ) : null}
          </div>
        ) : message.insufficientEvidence ? (
          <div className="space-y-2.5">
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-md border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p className="font-semibold">
                  Not enough verified workspace documentation
                </p>
                <p className="leading-relaxed">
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
