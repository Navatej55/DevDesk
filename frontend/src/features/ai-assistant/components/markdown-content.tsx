"use client";

import { isValidElement, useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import "katex/dist/katex.min.css";

import { Button } from "@/components/ui/button";

const CODE_SEGMENT_RE = /(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g;
const DISPLAY_BRACKET_MATH_RE = /\\\[([\s\S]+?)\\\]/g;
const DISPLAY_DOLLAR_MATH_RE = /\$\$([\s\S]+?)\$\$/g;
const INLINE_PAREN_MATH_RE = /\\\(([^\n]*?\S[^\n]*?)\\\)/g;

/**
 * Normalize LaTeX \(...\) / \[...\] and single-line $$...$$ delimiters outside code
 * blocks so remark-math consistently parses display equations into .katex-display blocks.
 */
function normalizeMathDelimiters(markdown: string): string {
  if (
    !markdown.includes("\\(") &&
    !markdown.includes("\\[") &&
    !markdown.includes("$$")
  ) {
    return markdown;
  }

  return markdown
    .split(CODE_SEGMENT_RE)
    .map((segment, index) => {
      if (index % 2 === 1) {
        return segment;
      }
      return segment
        .replace(
          DISPLAY_BRACKET_MATH_RE,
          (_, expr: string) => `\n\n$$\n${expr.trim()}\n$$\n\n`,
        )
        .replace(
          DISPLAY_DOLLAR_MATH_RE,
          (_, expr: string) => `\n\n$$\n${expr.trim()}\n$$\n\n`,
        )
        .replace(INLINE_PAREN_MATH_RE, (_, expr: string) => `$${expr.trim()}$`)
        .replace(/\n{3,}/g, "\n\n");
    })
    .join("");
}

function sanitizeUrl(href?: string): string | null {
  if (!href) return null;
  const trimmed = href.trim();
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function extractNodeText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractNodeText).join("");
  }
  if (isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }
  return "";
}

function CodeBlock({ children }: { children: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const rawText = extractNodeText(children).replace(/\n$/, "");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted browser environments
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-md border border-border bg-surface-sunken">
      <div className="flex items-center justify-between border-b border-border bg-muted/50 px-3 py-1 text-[11px] text-muted-foreground">
        <span className="font-mono">Code</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => void handleCopy()}
          aria-label="Copy code block"
          className="h-6 gap-1 px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-status-done" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </Button>
      </div>
      <pre className="overflow-x-auto p-3 text-xs leading-relaxed">
        {children}
      </pre>
    </div>
  );
}

interface MarkdownContentProps {
  content: string;
}

export function MarkdownContent({ content }: MarkdownContentProps) {
  const normalizedContent = useMemo(
    () => normalizeMathDelimiters(content),
    [content],
  );

  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-foreground">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: true }]]}
        rehypePlugins={[[rehypeKatex, { strict: false, throwOnError: false }]]}
        components={{
          h1: ({ children }) => (
            <h1 className="mt-4 mb-1.5 text-base font-semibold tracking-tight first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mt-3.5 mb-1 text-sm font-semibold tracking-tight first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-3 mb-1 text-sm font-medium first:mt-0">
              {children}
            </h3>
          ),
          p: ({ children }) => <p className="leading-relaxed">{children}</p>,
          ul: ({ children }) => (
            <ul className="list-disc space-y-1 pl-5">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal space-y-1 pl-5">{children}</ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-border pl-3 text-muted-foreground italic">
              {children}
            </blockquote>
          ),
          a: ({ href, children }) => {
            const safeHref = sanitizeUrl(href);
            if (!safeHref) {
              return <span className="underline decoration-dotted">{children}</span>;
            }
            return (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-brand underline underline-offset-4 hover:text-brand-hover"
              >
                {children}
              </a>
            );
          },
          pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
          code: ({ className, children, ...props }) => {
            const isBlock = Boolean(className?.includes("language-"));
            if (isBlock) {
              return (
                <code className={`font-mono text-xs ${className ?? ""}`} {...props}>
                  {children}
                </code>
              );
            }
            return (
              <code
                className="rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] text-foreground"
                {...props}
              >
                {children}
              </code>
            );
          },
          table: ({ children }) => (
            <div className="my-2 overflow-x-auto rounded-md border">
              <table className="w-full border-collapse text-left text-xs">
                {children}
              </table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border-b bg-muted/50 px-3 py-1.5 font-medium">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-b px-3 py-1.5 last:border-b-0">{children}</td>
          ),
        }}
      >
        {normalizedContent}
      </ReactMarkdown>
    </div>
  );
}
