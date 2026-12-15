"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  Bot,
  Eraser,
  FolderKanban,
  Send,
  Sparkles,
} from "lucide-react";

import { EmptyWorkspaceGate } from "@/components/dashboard/empty-workspace-gate";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { AiAssistantSkeleton } from "@/components/layout/route-loading-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ChatMessageItem } from "@/features/ai-assistant/components/chat-message-item";
import {
  MAX_QUESTION_LENGTH,
  useRagChat,
  validateQuestionText,
} from "@/features/ai-assistant/hooks/use-rag-chat";
import { projectsApi } from "@/lib/api/projects";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";

const SUGGESTED_QUESTIONS = [
  "Explain how authentication and session tokens work in our application.",
  "What storage, chunking, and file size limits apply to uploaded docs?",
  "How does DevDesk guarantee concurrency-safe issue numbering?",
];

interface WorkspaceAiAssistantContentProps {
  orgId: string;
  orgName: string;
  token: string;
}

function WorkspaceAiAssistantContent({
  orgId,
  orgName,
  token,
}: WorkspaceAiAssistantContentProps) {
  const [input, setInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const bottomAnchorRef = useRef<HTMLDivElement>(null);

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects.all(orgId),
    queryFn: () => projectsApi.list(token, orgId),
    enabled: Boolean(token && orgId),
  });

  const projects = projectsQuery.data ?? [];

  const {
    messages,
    selectedProjectId,
    selectedScopeLabel,
    setSelectedProjectId,
    isAsking,
    askQuestion,
    retryFailedMessage,
    clearConversation,
  } = useRagChat(orgId, projects);

  useEffect(() => {
    bottomAnchorRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isAsking]);

  const submitQuestion = async (questionText?: string) => {
    if (isAsking) return;
    const raw = questionText ?? input;
    const err = validateQuestionText(raw);
    if (err) {
      setInputError(err);
      return;
    }
    setInputError(null);
    if (!questionText) {
      setInput("");
    }
    await askQuestion(raw);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submitQuestion();
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-8.5rem)] flex-col gap-5">
      <PageHeader
        title="AI Assistant"
        description={`Ask technical questions grounded strictly in ${orgName}'s indexed Knowledge Base.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <FolderKanban
                className="h-3.5 w-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <select
                aria-label="Retrieval scope"
                value={selectedProjectId ?? ""}
                onChange={(e) =>
                  setSelectedProjectId(e.target.value || null)
                }
                disabled={isAsking}
                className="h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">Scope: Entire workspace</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    Project: {project.key} — {project.name}
                  </option>
                ))}
              </select>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={clearConversation}
              disabled={messages.length === 0 && !isAsking}
            >
              <Eraser className="mr-1.5 h-3.5 w-3.5" />
              Clear chat
            </Button>

            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<Link href="/knowledge" />}
            >
              <BookOpen className="mr-1.5 h-3.5 w-3.5" />
              Knowledge Base
            </Button>
          </div>
        }
      />

      {/* Active Retrieval Context Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/25 px-3.5 py-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-2">
          <span>Retrieval scope:</span>
          <Badge variant="secondary" className="font-medium">
            {selectedScopeLabel}
          </Badge>
        </div>
        <span>Session-only conversation (cleared on workspace switch or reload)</span>
      </div>

      {/* Chat Thread Area */}
      <div className="flex-1 space-y-4">
        {messages.length === 0 ? (
          <Card>
            <CardContent className="space-y-5 p-6 sm:p-8">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border bg-muted text-foreground">
                  <Bot className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold">
                    Grounded Engineering Q&amp;A
                  </h2>
                  <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
                    Answers are synthesized strictly from your indexed documents
                    using hybrid semantic + keyword search with verified chunk
                    citations. When documentation is insufficient, DevDesk says
                    so clearly instead of guessing.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Try an example question
                </p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={isAsking}
                      onClick={() => void submitQuestion(q)}
                      className="rounded-md border bg-background px-3 py-2.5 text-left text-xs leading-relaxed transition-colors hover:border-foreground/30 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4" aria-label="Conversation history">
            {messages.map((message) => (
              <ChatMessageItem
                key={message.id}
                message={message}
                onRetry={(m) => void retryFailedMessage(m)}
                disableRetry={isAsking}
              />
            ))}
          </div>
        )}
        <div ref={bottomAnchorRef} />
      </div>

      {/* Question Composer */}
      <div className="sticky bottom-0 z-20 rounded-lg border bg-card p-3 shadow-xs">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion();
          }}
          className="space-y-2"
        >
          <Textarea
            aria-label="Ask a question about your workspace documentation"
            placeholder={`Ask about ${selectedScopeLabel} documentation… (Enter to send, Shift+Enter for new line)`}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              if (inputError) setInputError(null);
            }}
            onKeyDown={handleKeyDown}
            disabled={isAsking}
            rows={2}
            maxLength={MAX_QUESTION_LENGTH}
            className="min-h-[60px] resize-none border-0 bg-transparent px-1 py-1 text-sm shadow-none focus-visible:ring-0"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
            <div className="text-[11px] text-muted-foreground">
              {inputError ? (
                <span className="font-medium text-destructive">
                  {inputError}
                </span>
              ) : (
                <span>
                  Press{" "}
                  <kbd className="rounded border bg-muted px-1 py-0.5 font-mono text-[10px]">
                    Enter
                  </kbd>{" "}
                  to send ·{" "}
                  <kbd className="rounded border bg-muted px-1 py-0.5 font-mono text-[10px]">
                    Shift+Enter
                  </kbd>{" "}
                  for newline
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] tabular-nums text-muted-foreground">
                {input.trim().length}/{MAX_QUESTION_LENGTH}
              </span>
              <Button
                type="submit"
                size="sm"
                disabled={isAsking || input.trim().length < 3}
                className="h-8 gap-1.5"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{isAsking ? "Generating…" : "Ask question"}</span>
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export function AiAssistantView() {
  const { token, user, activeOrgId } = useAuthStore();
  const organizations = user?.organizations ?? [];
  const activeOrg =
    organizations.find((org) => org.id === activeOrgId) ?? organizations[0];

  if (user && organizations.length === 0) {
    return (
      <AppShell breadcrumb="Get Started">
        <EmptyWorkspaceGate />
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumb="AI Assistant">
      {activeOrg && token ? (
        <WorkspaceAiAssistantContent
          key={activeOrg.id}
          orgId={activeOrg.id}
          orgName={activeOrg.name}
          token={token}
        />
      ) : (
        <AiAssistantSkeleton />
      )}
    </AppShell>
  );
}
