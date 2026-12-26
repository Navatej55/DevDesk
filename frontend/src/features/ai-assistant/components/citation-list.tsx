"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, ExternalLink, FileText } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { CitationItem } from "@/features/ai-assistant/types/ai";

interface CitationListProps {
  citations: CitationItem[];
}

interface DocumentCitationGroup {
  documentId: string;
  documentTitle: string;
  items: {
    citation: CitationItem;
    refNumber: number;
  }[];
}

function formatPageRange(
  pageNumber: number | null,
  pageEnd: number | null,
): string | null {
  if (pageNumber === null) return null;
  if (pageEnd !== null && pageEnd !== pageNumber) {
    return `pp. ${pageNumber}–${pageEnd}`;
  }
  return `p. ${pageNumber}`;
}

function CitationRow({
  citation,
  refNumber,
}: {
  citation: CitationItem;
  refNumber: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const pageLabel = formatPageRange(citation.page_number, citation.page_end);

  return (
    <div className="rounded-md border border-border bg-card text-xs">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-accent/45 focus-visible:ring-2 focus-visible:ring-ring/45 focus-visible:outline-none"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          )}
          <span className="font-mono text-[11px] font-semibold text-brand">
            [C{refNumber}]
          </span>
          <span className="text-muted-foreground tabular-nums">
            Chunk #{citation.chunk_index + 1}
          </span>
          {pageLabel ? (
            <Badge
              variant="outline"
              className="h-4 rounded-md px-1.5 font-mono text-[10px] font-normal"
            >
              {pageLabel}
            </Badge>
          ) : null}
          {citation.retrieval_sources.map((src) => (
            <Badge
              key={src}
              variant="secondary"
              className="h-4 rounded-md px-1.5 text-[10px] font-normal capitalize"
            >
              {src === "vector" ? "Semantic" : "Keyword"}
            </Badge>
          ))}
        </div>

        <span className="shrink-0 text-[11px] text-muted-foreground">
          {expanded ? "Hide excerpt" : "Show excerpt"}
        </span>
      </button>

      {expanded ? (
        <div className="space-y-2 border-t border-border bg-surface-sunken/60 px-3 py-2.5">
          <blockquote className="border-l-2 border-brand/45 pl-3 leading-relaxed text-foreground/90">
            “{citation.excerpt}”
          </blockquote>
          <div className="flex flex-wrap items-center gap-3 pl-3 font-mono text-[11px] text-muted-foreground tabular-nums">
            <span>RRF score: {citation.score.toFixed(4)}</span>
            {citation.vector_similarity !== null ? (
              <span>Cosine: {citation.vector_similarity.toFixed(3)}</span>
            ) : null}
            {citation.fts_score !== null ? (
              <span>FTS rank: {citation.fts_score.toFixed(3)}</span>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function CitationList({ citations }: CitationListProps) {
  const groups = useMemo<DocumentCitationGroup[]>(() => {
    const byDoc = new Map<string, DocumentCitationGroup>();
    citations.forEach((citation, index) => {
      const existing = byDoc.get(citation.document_id);
      const item = { citation, refNumber: index + 1 };
      if (existing) {
        existing.items.push(item);
      } else {
        byDoc.set(citation.document_id, {
          documentId: citation.document_id,
          documentTitle: citation.document_title,
          items: [item],
        });
      }
    });
    return Array.from(byDoc.values());
  }, [citations]);

  if (citations.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2.5 border-t pt-3" aria-label="Source citations">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-muted-foreground">
          Sources ({citations.length}{" "}
          {citations.length === 1 ? "citation" : "citations"} across{" "}
          {groups.length} {groups.length === 1 ? "document" : "documents"})
        </p>
      </div>

      <div className="space-y-2.5">
        {groups.map((group) => (
          <div
            key={group.documentId}
            className="space-y-1.5 rounded-lg border border-border bg-surface-sunken/50 p-2.5"
          >
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <FileText
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="truncate text-xs font-medium text-foreground">
                  {group.documentTitle}
                </span>
              </div>
              <Link
                href={`/knowledge?q=${encodeURIComponent(group.documentTitle)}`}
                className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-brand hover:underline"
              >
                <span>Open in Knowledge</span>
                <ExternalLink className="h-3 w-3" />
              </Link>
            </div>

            <div className="space-y-1.5">
              {group.items.map(({ citation, refNumber }) => (
                <CitationRow
                  key={citation.chunk_id}
                  citation={citation}
                  refNumber={refNumber}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
