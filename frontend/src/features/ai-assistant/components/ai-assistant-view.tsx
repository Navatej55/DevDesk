"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  Bot,
  Eraser,
  FolderKanban,
  Send,
  Sparkles,
  UploadCloud,
} from "lucide-react";

import { EmptyWorkspaceGate } from "@/components/dashboard/empty-workspace-gate";
import { AppShell } from "@/components/layout/app-shell";
import { AiAssistantSkeleton } from "@/components/layout/route-loading-skeleton";
import { AppSelect, type AppSelectOption } from "@/components/ui/app-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ChatMessageItem } from "@/features/ai-assistant/components/chat-message-item";
import {
  MAX_QUESTION_LENGTH,
  useRagChat,
  validateQuestionText,
} from "@/features/ai-assistant/hooks/use-rag-chat";
import { documentsApi } from "@/features/knowledge/api/documents";
import { projectsApi } from "@/lib/api/projects";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";

const SUGGESTED_QUESTIONS = [
  "Explain the architecture documented in this workspace.",
  "Find the authentication flow in our technical documents.",
  "Summarize the deployment process.",
  "What do our documents say about database migrations?",
];

const DOC_SNAPSHOT_PARAMS = {
  limit: 100,
  offset: 0,
  sort_by: "created_at" as const,
  sort_order: "desc" as const,
};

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
  const uid = useId();
  const [input, setInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const bottomAnchorRef = useRef<HTMLDivElement>(null);

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects.all(orgId),
    queryFn: () => projectsApi.list(token, orgId),
    enabled: Boolean(token && orgId),
  });

  const docsSnapshotQuery = useQuery({
    queryKey: queryKeys.documents.list(orgId, DOC_SNAPSHOT_PARAMS),
    queryFn: () => documentsApi.list(token, orgId, DOC_SNAPSHOT_PARAMS),
    enabled: Boolean(token && orgId),
  });

  const projects = useMemo(
    () => projectsQuery.data ?? [],
    [projectsQuery.data],
  );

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

  const scopeOptions = useMemo<AppSelectOption[]>(
    () => [
      { value: "", label: "Scope: Entire workspace" },
      ...projects.map((project) => ({
        value: project.id,
        label: `Project: ${project.key} — ${project.name}`,
      })),
    ],
    [projects],
  );

  // Real indexed document count scoped to the selected retrieval scope.
  const docsItems = useMemo(
    () => docsSnapshotQuery.data?.items ?? [],
    [docsSnapshotQuery.data?.items],
  );
  const scopedIndexedCount = useMemo(() => {
    const relevant = selectedProjectId
      ? docsItems.filter((d) => d.project_id === selectedProjectId)
      : docsItems;
    return relevant.filter((d) => d.status === "indexed").length;
  }, [docsItems, selectedProjectId]);
  const docsLoaded = docsSnapshotQuery.isSuccess;
  const docsTruncated =
    (docsSnapshotQuery.data?.total ?? 0) > docsItems.length;

  useEffect(() => {
    if (messages.length === 0 && !isAsking) return;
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
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Compact Fixed Chat Toolbar */}
      <div className="shrink-0 border-b border-border bg-background px-4 py-2.5 sm:px-6 sm:py-3">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-heading text-lg font-semibold tracking-[-0.02em] text-foreground">
                AI Assistant
              </h1>
              <Badge
                variant="secondary"
                className="h-5 rounded-md px-1.5 font-mono text-[10px] font-medium"
              >
                {selectedScopeLabel}
              </Badge>
              {docsLoaded ? (
                <Badge
                  variant={scopedIndexedCount > 0 ? "success" : "warning"}
                  className="h-5 rounded-md px-1.5 text-[10px] font-medium tabular-nums"
                >
                  {docsTruncated ? `${scopedIndexedCount}+` : scopedIndexedCount}{" "}
                  indexed{" "}
                  {scopedIndexedCount === 1 && !docsTruncated ? "doc" : "docs"}
                </Badge>
              ) : null}
            </div>
            <p className="hidden truncate text-xs text-muted-foreground sm:block">
              Knowledge-grounded answers with verbatim chunk citations for{" "}
              {orgName}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap">
            <div className="flex items-center gap-1.5">
              <FolderKanban
                className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <AppSelect
                id={`${uid}-scope`}
                ariaLabel="Retrieval scope"
                value={selectedProjectId ?? ""}
                onValueChange={(next) => setSelectedProjectId(next || null)}
                options={scopeOptions}
                disabled={isAsking}
                align="end"
              />
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={clearConversation}
              disabled={messages.length === 0 && !isAsking}
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              Clear chat
            </Button>

            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<Link href="/knowledge" />}
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              Knowledge Base
            </Button>
          </div>
        </div>
      </div>

      {/* Dedicated Scrollable Conversation Viewport */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto w-full max-w-4xl">
          {messages.length === 0 ? (
            <div className="mx-auto flex max-w-2xl flex-col gap-6 py-4 sm:py-8">
              <div className="space-y-3 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-brand-border bg-brand-soft text-brand">
                  <Bot className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-heading text-xl font-semibold tracking-[-0.02em] text-foreground">
                    Ask your workspace documentation
                  </h2>
                  <p className="mx-auto max-w-lg text-[13px] leading-relaxed text-muted-foreground">
                    Answers are synthesized strictly from indexed Knowledge Base
                    documents using hybrid semantic + keyword retrieval with
                    verified chunk citations. When evidence is insufficient,
                    DevDesk says so instead of guessing.
                  </p>
                </div>
              </div>

              {docsLoaded && scopedIndexedCount === 0 ? (
                <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-status-progress-border bg-status-progress-soft p-3.5 text-xs text-status-progress sm:flex-row sm:items-center">
                  <div className="space-y-0.5">
                    <p className="font-medium">
                      No indexed documents in {selectedScopeLabel} yet
                    </p>
                    <p className="text-status-progress/85">
                      Upload a PDF, TXT, or Markdown file to receive grounded
                      answers with citations.
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    nativeButton={false}
                    render={<Link href="/knowledge" />}
                    className="shrink-0 bg-card text-foreground"
                  >
                    <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                    Upload docs
                  </Button>
                </div>
              ) : null}

              <div className="space-y-2.5">
                <p className="flex items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Sparkles className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                  Suggested engineering prompts
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={isAsking}
                      onClick={() => void submitQuestion(q)}
                      className="group flex items-start justify-between gap-3 rounded-lg border border-border bg-card px-3.5 py-3 text-left text-[13px] leading-snug text-foreground transition-colors hover:border-brand-border hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring/45 focus-visible:outline-none disabled:opacity-50"
                    >
                      <span>{q}</span>
                      <ArrowRight
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-brand"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5" aria-label="Conversation history">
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
      </div>

      {/* Anchored Bottom Composer */}
      <div className="shrink-0 border-t border-border bg-background px-4 py-3 sm:px-6">
        <div className="mx-auto w-full max-w-4xl">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitQuestion();
            }}
            className="rounded-lg border border-border bg-card p-2.5 shadow-xs transition-[border-color] focus-within:border-ring"
          >
            <Textarea
              id={`${uid}-question`}
              name="question"
              aria-label="Ask a question about your workspace documentation"
              placeholder={`Ask about ${selectedScopeLabel} documentation…`}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (inputError) setInputError(null);
              }}
              onKeyDown={handleKeyDown}
              disabled={isAsking}
              rows={2}
              maxLength={MAX_QUESTION_LENGTH}
              className="min-h-[52px] max-h-36 resize-none border-0 bg-transparent px-1.5 py-1 text-[13px] shadow-none focus-visible:ring-0"
            />

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
              <div className="text-[11px] text-muted-foreground">
                {inputError ? (
                  <span className="font-medium text-priority-urgent">
                    {inputError}
                  </span>
                ) : (
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>
                      <kbd className="rounded border border-border bg-muted px-1 py-0.5 font-mono text-[10px]">
                        Enter
                      </kbd>{" "}
                      to send
                    </span>
                    <span className="text-border" aria-hidden="true">
                      ·
                    </span>
                    <span>
                      <kbd className="rounded border border-border bg-muted px-1 py-0.5 font-mono text-[10px]">
                        Shift+Enter
                      </kbd>{" "}
                      newline
                    </span>
                    <span className="hidden text-border sm:inline" aria-hidden="true">
                      ·
                    </span>
                    <span className="hidden sm:inline">
                      Session-only conversation
                    </span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {input.trim().length}/{MAX_QUESTION_LENGTH}
                </span>
                <Button
                  type="submit"
                  variant="brand"
                  size="sm"
                  disabled={isAsking || input.trim().length < 3}
                  className="h-8 gap-1.5"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isAsking ? "Generating…" : "Ask question"}</span>
                </Button>
              </div>
            </div>
          </form>
        </div>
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
    <AppShell breadcrumb="AI Assistant" fullHeight>
      {activeOrg && token ? (
        <WorkspaceAiAssistantContent
          key={activeOrg.id}
          orgId={activeOrg.id}
          orgName={activeOrg.name}
          token={token}
        />
      ) : (
        <div className="p-4 sm:p-6">
          <AiAssistantSkeleton />
        </div>
      )}
    </AppShell>
  );
}
