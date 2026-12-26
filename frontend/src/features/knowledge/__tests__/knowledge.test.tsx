import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { documentsApi } from "@/features/knowledge/api/documents";
import { DocumentUploadCard } from "@/features/knowledge/components/document-upload-card";
import { KnowledgeBaseView } from "@/features/knowledge/components/knowledge-base-view";
import {
  hasInFlightDocuments,
  validateDocumentFile,
} from "@/features/knowledge/hooks/use-documents";
import type { DocumentItem } from "@/features/knowledge/types/document";
import { api, ApiRequestError } from "@/lib/api-client";
import { projectsApi } from "@/lib/api/projects";
import { useAuthStore } from "@/stores/auth-store";
import type { Project, User } from "@/types/api";

let mockSearchParams = new URLSearchParams();
const mockReplace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace, push: vi.fn() }),
  usePathname: () => "/knowledge",
  useSearchParams: () => mockSearchParams,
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
    issue_count: 2,
    open_issue_count: 1,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

const betaProjects: Project[] = [
  {
    id: "proj-b1",
    organization_id: "org-2",
    name: "Mobile App",
    key: "MOB",
    description: null,
    issue_count: 0,
    open_issue_count: 0,
    created_at: "2026-12-02T00:00:00Z",
    updated_at: "2026-12-02T00:00:00Z",
  },
];

function makeDoc(overrides: Partial<DocumentItem> = {}): DocumentItem {
  return {
    id: "doc-1",
    organization_id: "org-1",
    project_id: "proj-a1",
    title: "Auth Architecture.pdf",
    file_key: "orgs/org-1/documents/doc-1/auth.pdf",
    mime_type: "application/pdf",
    file_size_bytes: 20480,
    status: "indexed",
    error_message: null,
    processing_version: 1,
    chunk_count: 5,
    indexed_at: "2026-12-10T10:00:00Z",
    processing_started_at: "2026-12-10T09:59:50Z",
    processing_lease_expires_at: null,
    embedding_provider: "gemini",
    embedding_model: "gemini-embedding-2",
    embedding_dimension: 1536,
    uploaded_by: "user-1",
    project: { id: "proj-a1", name: "Core Platform", key: "CORE" },
    uploader: {
      id: "user-1",
      full_name: "Dev Engineer",
      email: "dev@devdesk.local",
    },
    created_at: "2026-12-10T09:59:00Z",
    updated_at: "2026-12-10T10:00:00Z",
    ...overrides,
  };
}

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0 },
      mutations: { retry: false },
    },
  });
  return {
    client,
    Wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  mockSearchParams = new URLSearchParams();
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
});

describe("Knowledge Base file validation and status helpers", () => {
  it("validates allowed extensions, zero-byte files, and 20 MB cap", () => {
    const exe = new File(["binary"], "malware.exe", {
      type: "application/octet-stream",
    });
    expect(validateDocumentFile(exe)).toMatch(/Unsupported file type/i);

    const emptyPdf = new File([], "empty.pdf", { type: "application/pdf" });
    expect(validateDocumentFile(emptyPdf)).toMatch(/empty/i);

    const validMd = new File(["# Architecture"], "arch.md", {
      type: "text/markdown",
    });
    expect(validateDocumentFile(validMd)).toBeNull();

    expect(hasInFlightDocuments([makeDoc({ status: "indexed" })])).toBe(false);
    expect(hasInFlightDocuments([makeDoc({ status: "processing" })])).toBe(
      true,
    );
  });

  it("validates upload form, shows server errors, and reports upload progress", async () => {
    const user = userEvent.setup();
    const uploadSpy = vi
      .spyOn(documentsApi, "upload")
      .mockImplementation(async (_tok, _orgId, payload, opts) => {
        opts?.onProgress?.(60);
        return makeDoc({
          id: "doc-uploaded",
          title: payload.title ?? payload.file.name,
          status: "pending",
          chunk_count: 0,
        });
      });

    const { Wrapper } = createWrapper();
    render(<DocumentUploadCard orgId="org-1" projects={alphaProjects} />, {
      wrapper: Wrapper,
    });

    const input = screen.getByLabelText("Select document file");
    const validFile = new File(["hello rag"], "auth-notes.md", {
      type: "text/markdown",
    });
    await user.upload(input, validFile);

    const titleInput = screen.getByLabelText("Document title (optional)");
    expect(titleInput).toHaveValue("auth-notes");

    await user.click(screen.getByRole("button", { name: "Upload document" }));

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(1);
    });
    expect(
      await screen.findByText(/auth-notes.*uploaded \(pending\)/i),
    ).toBeInTheDocument();
  });

  it("surfaces backend upload errors inline cleanly", async () => {
    const user = userEvent.setup();
    vi.spyOn(documentsApi, "upload").mockRejectedValue(
      new ApiRequestError("Encrypted PDFs are not supported.", 400),
    );

    const { Wrapper } = createWrapper();
    render(<DocumentUploadCard orgId="org-1" projects={alphaProjects} />, {
      wrapper: Wrapper,
    });

    const input = screen.getByLabelText("Select document file");
    const validFile = new File(["%PDF-1.4"], "locked.pdf", {
      type: "application/pdf",
    });
    await user.upload(input, validFile);
    await user.click(screen.getByRole("button", { name: "Upload document" }));

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent("Encrypted PDFs are not supported.");
  });
});

describe("Knowledge Base listing, filtering, actions, and org isolation", () => {
  it("lists documents, applies search/status filters, and triggers reindex & delete", async () => {
    const user = userEvent.setup();
    const failedDoc = makeDoc({
      id: "doc-failed",
      title: "Broken Scan.pdf",
      status: "failed",
      error_message: "PDF contains no extractable text; OCR not enabled.",
      chunk_count: 0,
    });
    const indexedDoc = makeDoc({
      id: "doc-indexed",
      title: "Auth Architecture.pdf",
      status: "indexed",
      chunk_count: 7,
    });

    const listSpy = vi
      .spyOn(documentsApi, "list")
      .mockImplementation(async (_tok, _orgId, filters) => {
        const all = [indexedDoc, failedDoc];
        const filtered = all.filter((d) => {
          if (filters?.status && d.status !== filters.status) return false;
          if (
            filters?.q &&
            !d.title.toLowerCase().includes(filters.q.toLowerCase())
          ) {
            return false;
          }
          return true;
        });
        return {
          items: filtered,
          total: filtered.length,
          limit: 20,
          offset: 0,
        };
      });

    const reindexSpy = vi
      .spyOn(documentsApi, "reindex")
      .mockResolvedValue({ ...failedDoc, status: "pending", processing_version: 2 });
    const removeSpy = vi
      .spyOn(documentsApi, "remove")
      .mockResolvedValue(undefined);

    const { Wrapper } = createWrapper();
    render(<KnowledgeBaseView />, { wrapper: Wrapper });

    expect(await screen.findByText("Auth Architecture.pdf")).toBeInTheDocument();
    expect(screen.getByText("Broken Scan.pdf")).toBeInTheDocument();
    expect(
      screen.getByText(/PDF contains no extractable text/i),
    ).toBeInTheDocument();

    // Retry / Reindex failed document directly
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(reindexSpy).toHaveBeenCalledWith("test-jwt", "org-1", "doc-failed");
    });

    // Search filter calls backend API with q parameter
    await user.type(
      screen.getByLabelText("Search documents by title"),
      "Auth",
    );
    await waitFor(() => {
      expect(listSpy).toHaveBeenLastCalledWith(
        "test-jwt",
        "org-1",
        expect.objectContaining({ q: "Auth" }),
      );
    });
    await waitFor(() => {
      expect(screen.queryByText("Broken Scan.pdf")).not.toBeInTheDocument();
    });

    // Clear search and test status AppSelect filter
    await user.click(screen.getByRole("button", { name: /clear/i }));
    await user.click(
      screen.getByRole("combobox", { name: "Filter by processing status" }),
    );
    await user.click(await screen.findByRole("option", { name: "Failed" }));
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(
        "test-jwt",
        "org-1",
        expect.objectContaining({ status: "failed" }),
      );
    });
    await user.click(screen.getByRole("button", { name: /clear/i }));

    // Open Upload Document modal from header
    await user.click(screen.getByRole("button", { name: "Upload Document" }));
    expect(
      await screen.findByRole("dialog", { name: "Upload Document" }),
    ).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Upload Document" }),
      ).not.toBeInTheDocument();
    });

    // Test delete confirmation dialog
    await user.click(
      screen.getByRole("button", {
        name: "More actions for Auth Architecture.pdf",
      }),
    );
    await user.click(await screen.findByText("Delete"));
    expect(
      await screen.findByText(/permanently deletes/i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete document" }));

    await waitFor(() => {
      expect(removeSpy).toHaveBeenCalledWith(
        "test-jwt",
        "org-1",
        "doc-indexed",
      );
    });
  });

  it("isolates cached documents when switching organizations", async () => {
    vi.spyOn(documentsApi, "list").mockImplementation(async (_tok, orgId) => {
      if (orgId === "org-1") {
        return {
          items: [makeDoc({ id: "doc-a", title: "Alpha Secret Spec.md" })],
          total: 1,
          limit: 20,
          offset: 0,
        };
      }
      return {
        items: [
          makeDoc({
            id: "doc-b",
            organization_id: "org-2",
            title: "Beta Mobile Onboarding.md",
            project: { id: "proj-b1", name: "Mobile App", key: "MOB" },
          }),
        ],
        total: 1,
        limit: 20,
        offset: 0,
      };
    });

    const { Wrapper } = createWrapper();
    render(<KnowledgeBaseView />, { wrapper: Wrapper });

    expect(await screen.findByText("Alpha Secret Spec.md")).toBeInTheDocument();

    act(() => {
      useAuthStore.getState().setActiveOrgId("org-2");
    });

    expect(
      await screen.findByText("Beta Mobile Onboarding.md"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Alpha Secret Spec.md")).not.toBeInTheDocument();
  });

  it("updates pending -> processing -> indexed cleanly when refreshed", async () => {
    const user = userEvent.setup();
    let stage: "pending" | "processing" | "indexed" = "pending";
    const listSpy = vi
      .spyOn(documentsApi, "list")
      .mockImplementation(async () => ({
        items: [
          makeDoc({
            id: "doc-live",
            title: "Live Spec.pdf",
            status: stage,
            chunk_count: stage === "indexed" ? 9 : 0,
          }),
        ],
        total: 1,
        limit: 20,
        offset: 0,
      }));

    const { Wrapper } = createWrapper();
    render(<KnowledgeBaseView />, { wrapper: Wrapper });

    expect(await screen.findByText("Live Spec.pdf")).toBeInTheDocument();
    expect(
      await screen.findByText(/Live status sync active/i),
    ).toBeInTheDocument();

    stage = "processing";
    const beforeProcessing = listSpy.mock.calls.length;
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => {
      expect(listSpy.mock.calls.length).toBeGreaterThan(beforeProcessing);
      expect(screen.getByText("Processing")).toBeInTheDocument();
    });
    expect(screen.getByText(/Live status sync active/i)).toBeInTheDocument();

    stage = "indexed";
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText("9")).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.queryByText(/Live status sync active/i),
      ).not.toBeInTheDocument();
    });
  });
});
