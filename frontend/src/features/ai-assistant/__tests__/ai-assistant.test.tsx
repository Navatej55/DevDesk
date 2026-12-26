import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ragApi } from "@/features/ai-assistant/api/rag";
import { AiAssistantView } from "@/features/ai-assistant/components/ai-assistant-view";
import { MarkdownContent } from "@/features/ai-assistant/components/markdown-content";
import type { AskQuestionResponse } from "@/features/ai-assistant/types/ai";
import { documentsApi } from "@/features/knowledge/api/documents";
import { api, ApiRequestError } from "@/lib/api-client";
import { projectsApi } from "@/lib/api/projects";
import { useAuthStore } from "@/stores/auth-store";
import type { Project, User } from "@/types/api";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/ai-assistant",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const testUser: User = {
  id: "user-1",
  email: "dev@devdesk.local",
  full_name: "Dev Engineer",
  is_active: true,
  organizations: [
    { id: "org-1", name: "Alpha Org", slug: "alpha-org", role: "owner" },
    { id: "org-2", name: "Beta Org", slug: "beta-org", role: "admin" },
  ],
};

const alphaProjects: Project[] = [
  {
    id: "proj-a1",
    organization_id: "org-1",
    name: "Core Platform",
    key: "CORE",
    description: null,
    issue_count: 3,
    open_issue_count: 2,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

const betaProjects: Project[] = [
  {
    id: "proj-b1",
    organization_id: "org-2",
    name: "Beta Data",
    key: "DATA",
    description: null,
    issue_count: 1,
    open_issue_count: 1,
    created_at: "2026-12-02T00:00:00Z",
    updated_at: "2026-12-02T00:00:00Z",
  },
];

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0 },
      mutations: { retry: false },
    },
  });
  return {
    Wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  useAuthStore.setState({
    token: "test-jwt",
    user: testUser,
    activeOrgId: "org-1",
    hasHydrated: true,
    sessionChecked: true,
  });
  vi.spyOn(api, "me").mockResolvedValue(testUser);
  vi.spyOn(projectsApi, "list").mockImplementation(async (_tok, orgId) =>
    orgId === "org-1" ? alphaProjects : betaProjects,
  );
  vi.spyOn(documentsApi, "list").mockResolvedValue({
    items: [
      {
        id: "doc-1",
        organization_id: "org-1",
        project_id: "proj-a1",
        title: "Auth Architecture.pdf",
        file_key: "orgs/org-1/auth.pdf",
        mime_type: "application/pdf",
        file_size_bytes: 20480,
        status: "indexed",
        error_message: null,
        processing_version: 1,
        chunk_count: 5,
        indexed_at: "2026-12-10T10:00:00Z",
        processing_started_at: null,
        processing_lease_expires_at: null,
        embedding_provider: "gemini",
        embedding_model: "gemini-embedding-2",
        embedding_dimension: 1536,
        uploaded_by: "user-1",
        project: { id: "proj-a1", name: "Core Platform", key: "CORE" },
        uploader: null,
        created_at: "2026-12-10T09:59:00Z",
        updated_at: "2026-12-10T10:00:00Z",
      },
    ],
    total: 1,
    limit: 100,
    offset: 0,
  });
});

describe("AI Assistant chat, Markdown, citations, scope, and org isolation", () => {
  it("submits question with project scope, renders Markdown and expandable citations, and blocks duplicates", async () => {
    const user = userEvent.setup();
    let resolveAsk!: (value: AskQuestionResponse) => void;
    const askSpy = vi.spyOn(ragApi, "askQuestion").mockImplementation(
      () =>
        new Promise<AskQuestionResponse>((resolve) => {
          resolveAsk = resolve;
        }),
    );

    const { Wrapper } = createWrapper();
    render(<AiAssistantView />, { wrapper: Wrapper });

    const scopeSelect = await screen.findByRole("combobox", {
      name: "Retrieval scope",
    });
    await user.click(scopeSelect);
    const coreOption = await screen.findByRole("option", {
      name: /Project: CORE — Core Platform/i,
    });
    await user.click(coreOption);

    const textarea = screen.getByLabelText(
      "Ask a question about your workspace documentation",
    );
    await user.type(textarea, "How does JWT refresh work?{Shift>}{Enter}{/Shift}Be concise.");
    // Shift+Enter inserted a newline without submitting yet
    expect(askSpy).not.toHaveBeenCalled();

    // Pressing Enter submits
    await user.keyboard("{Enter}");
    expect(askSpy).toHaveBeenCalledTimes(1);
    expect(askSpy).toHaveBeenCalledWith(
      "test-jwt",
      "org-1",
      {
        question: "How does JWT refresh work?\nBe concise.",
        project_id: "proj-a1",
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    // Duplicate submission prevented while generating
    expect(screen.getByRole("button", { name: /generating/i })).toBeDisabled();
    await user.keyboard("{Enter}");
    expect(askSpy).toHaveBeenCalledTimes(1);

    resolveAsk({
      answer:
        "## Token Rotation\n\n- Access tokens expire in **15 minutes** ([Safe](https://devdesk.local/docs), [Unsafe](javascript:alert(1))).\n\n```ts\nconst ttl = 15;\n```",
      grounded: true,
      insufficient_evidence: false,
      citations: [
        {
          document_id: "doc-1",
          document_title: "Auth Architecture.pdf",
          chunk_id: "chunk-1",
          chunk_index: 0,
          page_number: 2,
          page_end: 4,
          excerpt: "Access tokens expire in 15 minutes and refresh cookies rotate.",
          score: 0.0328,
          vector_similarity: 0.89,
          fts_score: 0.41,
          retrieval_sources: ["vector", "fts"],
        },
        {
          document_id: "doc-1",
          document_title: "Auth Architecture.pdf",
          chunk_id: "chunk-2",
          chunk_index: 1,
          page_number: null,
          page_end: null,
          excerpt: "Redis revokes replayed JTI keys immediately.",
          score: 0.0161,
          vector_similarity: 0.72,
          fts_score: null,
          retrieval_sources: ["vector"],
        },
      ],
      model: "gemini-2.5-flash",
      provider: "gemini",
      retrieved_chunk_count: 2,
    });

    expect(
      await screen.findByRole("heading", { name: "Token Rotation" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Safe" })).toHaveAttribute(
      "href",
      "https://devdesk.local/docs",
    );
    expect(screen.queryByRole("link", { name: "Unsafe" })).not.toBeInTheDocument();
    expect(screen.getByText("Grounded")).toBeInTheDocument();
    expect(screen.getByText("2 chunks retrieved")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy response" })).toBeInTheDocument();
    expect(screen.getByText("Auth Architecture.pdf")).toBeInTheDocument();
    expect(screen.getByText("pp. 2–4")).toBeInTheDocument();

    // Expand first citation excerpt
    const toggleButtons = screen.getAllByRole("button", {
      name: /show excerpt/i,
    });
    await user.click(toggleButtons[0]);
    expect(
      await screen.findByText(/Access tokens expire in 15 minutes and refresh cookies rotate/i),
    ).toBeInTheDocument();

    // Collapse excerpt cleanly
    await user.click(screen.getByRole("button", { name: /hide excerpt/i }));
    expect(
      screen.queryByText(/Access tokens expire in 15 minutes and refresh cookies rotate/i),
    ).not.toBeInTheDocument();
  });

  it("renders insufficient-evidence state without citations", async () => {
    const user = userEvent.setup();
    vi.spyOn(ragApi, "askQuestion").mockResolvedValue({
      answer: "The workspace documentation does not mention Helm TLS timers.",
      grounded: false,
      insufficient_evidence: true,
      citations: [],
      model: "gemini-2.5-flash",
      provider: "gemini",
      retrieved_chunk_count: 1,
    });

    const { Wrapper } = createWrapper();
    render(<AiAssistantView />, { wrapper: Wrapper });

    const textarea = await screen.findByLabelText(
      "Ask a question about your workspace documentation",
    );
    await user.type(textarea, "What is our Helm TLS timer?{Enter}");

    expect(
      await screen.findByText(/not enough verified workspace documentation/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Insufficient evidence")).toBeInTheDocument();
    expect(screen.queryByLabelText("Source citations")).not.toBeInTheDocument();
  });

  it("displays API errors with working retry and clears session when switching orgs", async () => {
    const user = userEvent.setup();
    const askSpy = vi
      .spyOn(ragApi, "askQuestion")
      .mockRejectedValueOnce(new ApiRequestError("Gemini rate limit exceeded", 429))
      .mockResolvedValueOnce({
        answer: "Recovered grounded answer.",
        grounded: true,
        insufficient_evidence: false,
        citations: [
          {
            document_id: "doc-9",
            document_title: "Runbook.md",
            chunk_id: "chunk-9",
            chunk_index: 0,
            page_number: 1,
            page_end: 1,
            excerpt: "Runbook recovery steps.",
            score: 0.03,
            vector_similarity: 0.85,
            fts_score: null,
            retrieval_sources: ["vector"],
          },
        ],
        model: "gemini-2.5-flash",
        provider: "gemini",
        retrieved_chunk_count: 1,
      });

    const { Wrapper } = createWrapper();
    render(<AiAssistantView />, { wrapper: Wrapper });

    const textarea = await screen.findByLabelText(
      "Ask a question about your workspace documentation",
    );
    await user.type(textarea, "How do we recover from rate limits?{Enter}");

    expect(
      await screen.findByText("Gemini rate limit exceeded"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /retry question/i }));
    expect(
      await screen.findByText("Recovered grounded answer."),
    ).toBeInTheDocument();
    expect(askSpy).toHaveBeenCalledTimes(2);

    // Switching organization clears conversation and loads Beta Org scope cleanly
    act(() => {
      useAuthStore.getState().setActiveOrgId("org-2");
    });

    await waitFor(() => {
      expect(
        screen.queryByText("Recovered grounded answer."),
      ).not.toBeInTheDocument();
    });
    const betaScope = await screen.findByRole("combobox", {
      name: "Retrieval scope",
    });
    await user.click(betaScope);
    expect(
      await screen.findByRole("option", { name: /Project: DATA — Beta Data/i }),
    ).toBeInTheDocument();
  });

  it("renders inline and block LaTeX equations via KaTeX without breaking Markdown or malformed math", async () => {
    const sample = [
      "### Attention Equations",
      "",
      "Divide dot products by $\\sqrt{d_k}$ and note the projection $W_i^Q \\in \\mathbb{R}^{d_{model} \\times d_k}$ with progression $2\\pi$.",
      "",
      "$$\\text{Attention}(Q, K, V) = \\text{softmax}\\left(\\frac{QK^T}{\\sqrt{d_k}}\\right)V$$",
      "",
      "- Positional sin term: \\(PE_{(pos,2i)} = \\sin(pos / 10000^{2i/d_{model}})\\)",
      "- Display bracket equation:",
      "",
      "\\[\\text{MultiHead}(Q, K, V) = \\text{Concat}(\\text{head}_1, \\dots, \\text{head}_h)W^O\\]",
      "",
      "| Symbol | Meaning |",
      "| --- | --- |",
      "| $d_k$ | Key dimension |",
      "",
      "```latex",
      "\\(\\sqrt{literal_in_code}\\)",
      "```",
      "",
      "Malformed expression $\\frac{1}{$ and unclosed $50 stays safe.",
    ].join("\n");

    const { container } = render(<MarkdownContent content={sample} />);

    // Heading, list, table, and code block still render cleanly
    expect(
      screen.getByRole("heading", { name: "Attention Equations" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText(/\\\(\\sqrt\{literal_in_code\}\\\)/)).toBeInTheDocument();

    // KaTeX elements are produced for inline, list, table, and display equations
    const katexNodes = container.querySelectorAll(".katex");
    const displayNodes = container.querySelectorAll(".katex-display");
    expect(katexNodes.length).toBeGreaterThanOrEqual(5);
    expect(displayNodes.length).toBeGreaterThanOrEqual(2);

    // Valid math rendered inside MathML/KaTeX DOM should not leave raw double-dollar delimiters
    expect(container.textContent).not.toContain("$$");
    expect(container.textContent).not.toContain("\\[");
    // Unclosed dollar/invalid command does not throw and preserves literal safety
    expect(container.textContent).toContain("stays safe.");
  });

  it("renders multi-citation expandable excerpts from Attention responses", async () => {
    const user = userEvent.setup();
    vi.spyOn(ragApi, "askQuestion").mockResolvedValue({
      answer:
        "Multi-head attention linearly projects $Q$, $K$, and $V$ $h$ times to attend to different representation subspaces.",
      grounded: true,
      insufficient_evidence: false,
      citations: [
        {
          document_id: "doc-attn",
          document_title: "NIPS-2017-attention-is-all-you-need-Paper",
          chunk_id: "chunk-12",
          chunk_index: 11,
          page_number: 4,
          page_end: 4,
          excerpt:
            "we found it beneficial to linearly project the queries, keys and values h times with different, learned linear projections to dk, dk and dv dimensions.",
          score: 0.032,
          vector_similarity: 0.805,
          fts_score: 0.677,
          retrieval_sources: ["vector", "fts"],
        },
        {
          document_id: "doc-attn",
          document_title: "NIPS-2017-attention-is-all-you-need-Paper",
          chunk_id: "chunk-13",
          chunk_index: 12,
          page_number: 4,
          page_end: 4,
          excerpt:
            "Multi-head attention allows the model to jointly attend to information from different representation subspaces at different positions. With a single attention head, averaging inhibits this.",
          score: 0.0315,
          vector_similarity: 0.848,
          fts_score: 0.565,
          retrieval_sources: ["vector", "fts"],
        },
      ],
      model: "gemini-2.5-flash",
      provider: "gemini",
      retrieved_chunk_count: 6,
    });

    const { Wrapper } = createWrapper();
    render(<AiAssistantView />, { wrapper: Wrapper });

    const textarea = await screen.findByLabelText(
      "Ask a question about your workspace documentation",
    );
    await user.type(
      textarea,
      "Why does multi-head attention use different learned projections?{Enter}",
    );

    expect(
      await screen.findByText(/2 citations across 1 document/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Chunk #12")).toBeInTheDocument();
    expect(screen.getByText("Chunk #13")).toBeInTheDocument();

    const expandButtons = screen.getAllByRole("button", { name: /show excerpt/i });
    expect(expandButtons).toHaveLength(2);
    await user.click(expandButtons[1]);
    expect(
      await screen.findByText(/different representation subspaces at different positions/i),
    ).toBeInTheDocument();
  });
});
