"use client";

import React, { Fragment, useState } from "react";
import { Check, Copy } from "lucide-react";

interface FormattedTextProps {
  text: string;
  className?: string;
}

export function FormattedText({ text, className = "" }: FormattedTextProps) {
  if (!text) return null;

  const blocks = parseMarkdownBlocks(text);

  return (
    <div className={`space-y-2.5 text-xs sm:text-sm leading-relaxed text-foreground ${className}`}>
      {blocks.map((block, idx) => {
        switch (block.type) {
          case "code_block":
            return (
              <CodeBlock
                key={idx}
                code={block.content}
                language={block.language}
              />
            );
          case "heading":
            if (block.level === 1) {
              return (
                <h2 key={idx} className="font-headline-sm text-base sm:text-lg font-bold text-foreground mt-4 mb-2 first:mt-0">
                  <InlineFormatted text={block.content} />
                </h2>
              );
            }
            if (block.level === 2) {
              return (
                <h3 key={idx} className="font-headline-sm text-sm sm:text-base font-bold text-foreground mt-3.5 mb-1.5 first:mt-0">
                  <InlineFormatted text={block.content} />
                </h3>
              );
            }
            return (
              <h4 key={idx} className="font-headline-sm text-xs sm:text-sm font-semibold text-foreground mt-3 mb-1 first:mt-0">
                <InlineFormatted text={block.content} />
              </h4>
            );
          case "bullet_list":
            return (
              <ul key={idx} className="space-y-1.5 my-2 pl-1">
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                    <span className="flex-1">
                      <InlineFormatted text={item} />
                    </span>
                  </li>
                ))}
              </ul>
            );
          case "numbered_list":
            return (
              <ol key={idx} className="space-y-1.5 my-2 pl-1">
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx} className="flex items-start gap-2">
                    <span className="font-code-sm text-xs font-semibold text-primary/90 shrink-0 min-w-[16px]">
                      {itemIdx + 1}.
                    </span>
                    <span className="flex-1">
                      <InlineFormatted text={item} />
                    </span>
                  </li>
                ))}
              </ol>
            );
          case "blockquote":
            return (
              <blockquote
                key={idx}
                className="border-l-2 border-primary bg-surface-container-low pl-3 py-1 my-2 rounded-r italic text-on-surface-variant text-xs sm:text-sm"
              >
                <InlineFormatted text={block.content} />
              </blockquote>
            );
          case "hr":
            return <hr key={idx} className="my-3 border-border" />;
          case "paragraph":
          default:
            return (
              <p key={idx} className="leading-relaxed">
                <InlineFormatted text={block.content} />
              </p>
            );
        }
      })}
    </div>
  );
}

function CodeBlock({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard access restricted
    }
  }

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-border bg-surface-container-lowest shadow-md">
      <div className="flex items-center justify-between border-b border-border bg-surface-container-low px-3.5 py-1.5 text-xs text-muted-foreground">
        <span className="font-code-sm text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          {language || "code"}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-surface-container hover:text-foreground transition-colors"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-500" />
              <span className="text-emerald-500">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-code-md text-xs sm:text-sm text-foreground leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function InlineFormatted({ text }: { text: string }) {
  if (!text) return null;

  const lines = text.split("\n");
  return (
    <>
      {lines.map((line, lineIdx) => (
        <Fragment key={lineIdx}>
          {lineIdx > 0 && <br />}
          <InlineSpan text={line} />
        </Fragment>
      ))}
    </>
  );
}

function InlineSpan({ text }: { text: string }) {
  if (!text) return null;

  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  const parts = text.split(tokenRegex);

  return (
    <>
      {parts.map((part, i) => {
        if (!part) return null;

        if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
          const content = part.slice(1, -1);
          return (
            <code
              key={i}
              className="rounded border border-border bg-surface-container px-1.5 py-0.5 font-code-sm text-[12px] font-medium text-foreground"
            >
              {content}
            </code>
          );
        }

        if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
          const content = part.slice(2, -2);
          return (
            <strong key={i} className="font-semibold text-foreground">
              {content}
            </strong>
          );
        }

        if (part.startsWith("*") && part.endsWith("*") && part.length >= 2) {
          const content = part.slice(1, -1);
          return (
            <em key={i} className="italic text-on-surface-variant">
              {content}
            </em>
          );
        }

        return <Fragment key={i}>{part}</Fragment>;
      })}
    </>
  );
}

type Block =
  | { type: "code_block"; content: string; language?: string }
  | { type: "heading"; level: number; content: string }
  | { type: "bullet_list"; items: string[] }
  | { type: "numbered_list"; items: string[] }
  | { type: "blockquote"; content: string }
  | { type: "hr" }
  | { type: "paragraph"; content: string };

function parseMarkdownBlocks(text: string): Block[] {
  const lines = text.split("\n");
  const blocks: Block[] = [];

  let inCodeBlock = false;
  let codeLang = "";
  let codeBuffer: string[] = [];

  let currentBulletItems: string[] = [];
  let currentNumberedItems: string[] = [];

  function flushLists() {
    if (currentBulletItems.length > 0) {
      blocks.push({ type: "bullet_list", items: [...currentBulletItems] });
      currentBulletItems = [];
    }
    if (currentNumberedItems.length > 0) {
      blocks.push({ type: "numbered_list", items: [...currentNumberedItems] });
      currentNumberedItems = [];
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // Code block toggle
    if (trimmed.startsWith("```")) {
      flushLists();
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeLang = trimmed.slice(3).trim();
        codeBuffer = [];
      } else {
        inCodeBlock = false;
        blocks.push({
          type: "code_block",
          content: codeBuffer.join("\n"),
          language: codeLang,
        });
        codeBuffer = [];
        codeLang = "";
      }
      continue;
    }

    if (inCodeBlock) {
      codeBuffer.push(rawLine);
      continue;
    }

    // Empty line
    if (!trimmed) {
      flushLists();
      continue;
    }

    // Horizontal rule
    if (trimmed === "---" || trimmed === "***" || trimmed === "___") {
      flushLists();
      blocks.push({ type: "hr" });
      continue;
    }

    // Headings
    if (trimmed.startsWith("### ")) {
      flushLists();
      blocks.push({ type: "heading", level: 3, content: trimmed.slice(4).trim() });
      continue;
    }
    if (trimmed.startsWith("## ")) {
      flushLists();
      blocks.push({ type: "heading", level: 2, content: trimmed.slice(3).trim() });
      continue;
    }
    if (trimmed.startsWith("# ")) {
      flushLists();
      blocks.push({ type: "heading", level: 1, content: trimmed.slice(2).trim() });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith("> ")) {
      flushLists();
      blocks.push({ type: "blockquote", content: trimmed.slice(2).trim() });
      continue;
    }

    // Bullet item
    const bulletMatch = trimmed.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      if (currentNumberedItems.length > 0) {
        blocks.push({ type: "numbered_list", items: [...currentNumberedItems] });
        currentNumberedItems = [];
      }
      currentBulletItems.push(bulletMatch[1]);
      continue;
    }

    // Numbered item
    const numberedMatch = trimmed.match(/^\d+[.)]\s+(.*)$/);
    if (numberedMatch) {
      if (currentBulletItems.length > 0) {
        blocks.push({ type: "bullet_list", items: [...currentBulletItems] });
        currentBulletItems = [];
      }
      currentNumberedItems.push(numberedMatch[1]);
      continue;
    }

    // Normal paragraph text
    flushLists();
    const prev = blocks[blocks.length - 1];
    if (prev && prev.type === "paragraph") {
      prev.content += "\n" + trimmed;
    } else {
      blocks.push({ type: "paragraph", content: trimmed });
    }
  }

  // Gracefully handle streaming open code blocks
  if (inCodeBlock && codeBuffer.length > 0) {
    blocks.push({
      type: "code_block",
      content: codeBuffer.join("\n"),
      language: codeLang,
    });
  }

  flushLists();

  return blocks;
}
