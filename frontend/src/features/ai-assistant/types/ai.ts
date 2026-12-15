export type {
  AskQuestionRequest,
  AskQuestionResponse,
  CitationItem,
  RetrievalSourceType,
} from "@/types/api";

import type { CitationItem } from "@/types/api";

export interface ChatScopeSummary {
  projectId: string | null;
  label: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  scope: ChatScopeSummary;
  status: "complete" | "loading" | "error";
  grounded?: boolean;
  insufficientEvidence?: boolean;
  citations?: CitationItem[];
  model?: string;
  provider?: string;
  retrievedChunkCount?: number;
  errorMessage?: string;
  retryQuestion?: string;
  retryProjectId?: string | null;
}
