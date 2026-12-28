"use client";

import type { Element, ElementContent, RootContent } from "hast";
import {
  createElement,
  forwardRef,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";

import { cn } from "../../lib/cn.js";
import { Button } from "../../primitives/controls.js";
import { Icon } from "../../primitives/icons.js";
import { CodeBlock, type CodeBlockProps } from "./code-block.js";
import type { CodeTheme } from "./highlighter.js";
import { MarkdownBlockParser, sanitizeUrl, type MarkdownBlock } from "./markdown-blocks.js";

export interface AvrelCitation {
  id: string;
  index: number;
  title?: string;
  sourceUrl?: string;
  snippet?: string;
}

export interface StreamingMessageProps extends Omit<
  HTMLAttributes<HTMLElement>,
  "content" | "children"
> {
  content: string;
  isStreaming?: boolean;
  citations?: readonly AvrelCitation[];
  onCitationClick?: (citationId: string) => void;
  codeTheme?: CodeTheme;
  renderCodeBlock?: (props: CodeBlockProps) => ReactNode;
  /** Parse raw HTML, then sanitize it against the same strict allowlist. Default false. */
  allowHtml?: boolean;
  error?: string | null;
  onRetry?: () => void;
  role?: string;
}

/** Coalesce streaming updates into at most one render per animation frame. */
export function useFrameBatchedContent(content: string, isStreaming: boolean): string {
  const [displayed, setDisplayed] = useState(content);
  // Adjust during render so a completed stream never leaves stale content behind.
  if ((!isStreaming || typeof requestAnimationFrame !== "function") && displayed !== content) {
    setDisplayed(content);
  }

  const latest = useRef(content);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    latest.current = content;
    if (!isStreaming) {
      if (frame.current !== null) {
        cancelAnimationFrame(frame.current);
        frame.current = null;
      }
      return;
    }
    if (typeof requestAnimationFrame !== "function") {
      return;
    }
    if (frame.current === null) {
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        setDisplayed(latest.current);
      });
    }
  }, [content, isStreaming]);

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
    },
    [],
  );

  if (!isStreaming || typeof requestAnimationFrame !== "function") return content;
  return displayed;
}

interface RenderOptions {
  citations: ReadonlyMap<number, AvrelCitation> | undefined;
  onCitationClick: ((citationId: string) => void) | undefined;
  codeTheme: CodeTheme | undefined;
  renderCodeBlock: ((props: CodeBlockProps) => ReactNode) | undefined;
  openFence: boolean;
  isStreaming: boolean;
}

function textContent(node: RootContent | ElementContent): string {
  if (node.type === "text") return node.value;
  if (node.type === "element") return node.children.map(textContent).join("");
  return "";
}

function citationIcon(domain: string): "books" | "code" | "github" | "globe" {
  if (domain === "github.com" || domain.endsWith(".github.com")) return "github";
  if (domain.startsWith("developer.") || domain.startsWith("docs.")) return "books";
  if (domain.includes("spec.") || (domain.endsWith(".org") && domain.startsWith("html.")))
    return "code";
  return "globe";
}

function renderText(
  value: string,
  key: string,
  options: RenderOptions,
  inLink: boolean,
): ReactNode {
  if (inLink || (!options.citations && !options.onCitationClick) || !value.includes("[")) {
    return value;
  }
  const parts: ReactNode[] = [];
  const regex = /\[(\d+)\]/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(value)) !== null) {
    const index = Number(match[1]);
    const citation = options.citations?.get(index);
    if (!citation && (options.citations || !options.onCitationClick)) continue;
    if (match.index > last) parts.push(value.slice(last, match.index));
    const id = citation?.id ?? String(index);
    const label = citation?.title ? `Citation ${index}: ${citation.title}` : `Citation ${index}`;
    let domain: string | null = null;
    if (citation?.sourceUrl) {
      try {
        domain = new URL(citation.sourceUrl).hostname.replace(/^www\./, "");
      } catch {
        domain = null;
      }
    }
    const punctuation = /^[.,;:!?]+/.test(value.slice(match.index + match[0].length));
    parts.push(
      <button
        key={`${key}-c${match.index}`}
        type="button"
        data-before-punctuation={punctuation ? "true" : undefined}
        className="avrel-streaming-message__citation"
        data-citation-id={id}
        data-has-domain={domain ? "true" : undefined}
        aria-label={label}
        title={citation?.title ?? domain ?? undefined}
        onClick={() => options.onCitationClick?.(id)}
      >
        {domain ? (
          <>
            <Icon
              name={citationIcon(domain)}
              size={16}
              className="avrel-streaming-message__citation-icon"
            />
            <span className="avrel-streaming-message__citation-domain">{domain}</span>
          </>
        ) : (
          <span>{index}</span>
        )}
      </button>,
    );
    last = match.index + match[0].length;
  }
  if (parts.length === 0) return value;
  if (last < value.length) parts.push(value.slice(last));
  return parts;
}

const TABLE_CONTAINERS = new Set(["table", "thead", "tbody", "tfoot", "tr"]);

function renderNode(
  node: RootContent | ElementContent,
  key: string,
  options: RenderOptions,
  inLink = false,
): ReactNode {
  if (node.type === "text") return renderText(node.value, key, options, inLink);
  if (node.type !== "element") return null;
  const element: Element = node;
  const tag = element.tagName;

  if (tag === "pre") {
    const codeElement = element.children.find(
      (child): child is Element => child.type === "element" && child.tagName === "code",
    );
    const classes = codeElement?.properties.className;
    const languageClass = Array.isArray(classes)
      ? classes.map(String).find((name) => name.startsWith("language-"))
      : undefined;
    let code = textContent(codeElement ?? element);
    if (code.endsWith("\n")) code = code.slice(0, -1);
    const props: CodeBlockProps = {
      code,
      language: languageClass ? languageClass.slice("language-".length) : "",
      isOpen: options.isStreaming && options.openFence,
      ...(options.codeTheme ? { codeTheme: options.codeTheme } : {}),
    };
    return (
      <div key={key} className="avrel-streaming-message__code">
        {options.renderCodeBlock ? options.renderCodeBlock(props) : <CodeBlock {...props} />}
      </div>
    );
  }

  if (tag === "code") {
    return (
      <code key={key} className="avrel-streaming-message__inline-code">
        {textContent(element)}
      </code>
    );
  }

  const children = (
    TABLE_CONTAINERS.has(tag)
      ? element.children.filter((child) => child.type !== "text" || child.value.trim() !== "")
      : element.children
  ).map((child, index) => renderNode(child, `${key}.${index}`, options, inLink || tag === "a"));

  if (tag === "a") {
    const href = sanitizeUrl(element.properties.href);
    if (!href) return <span key={key}>{children}</span>;
    const external = /^https?:/i.test(href);
    return (
      <a
        key={key}
        href={href}
        title={typeof element.properties.title === "string" ? element.properties.title : undefined}
        {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      >
        {children}
      </a>
    );
  }

  if (tag === "img") {
    const src = sanitizeUrl(element.properties.src, "image");
    if (!src) return null;
    return (
      <img
        key={key}
        src={src}
        alt={typeof element.properties.alt === "string" ? element.properties.alt : ""}
        loading="lazy"
        referrerPolicy="no-referrer"
      />
    );
  }

  if (tag === "input") {
    return (
      <input
        key={key}
        type="checkbox"
        className="avrel-streaming-message__task"
        checked={Boolean(element.properties.checked)}
        disabled
        readOnly
        aria-label={element.properties.checked ? "Completed task" : "Incomplete task"}
      />
    );
  }

  const props: Record<string, unknown> = { key };
  if (typeof element.properties.title === "string") props.title = element.properties.title;
  if (tag === "ol" && typeof element.properties.start === "number") {
    props.start = element.properties.start;
  }
  if (tag === "th" || tag === "td") {
    const align = element.properties.align;
    if (align === "left" || align === "center" || align === "right") {
      props["data-align"] = align;
    }
  }
  if (tag === "br" || tag === "hr") return createElement(tag, props);

  const rendered = createElement(tag, props, ...children);
  if (tag === "table") {
    return (
      <div
        key={key}
        className="avrel-streaming-message__table"
        role="region"
        aria-label="Table"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
      >
        {rendered}
      </div>
    );
  }
  return rendered;
}

const MarkdownBlockView = memo(function MarkdownBlockView({
  block,
  ...options
}: { block: MarkdownBlock } & RenderOptions) {
  return <>{block.tree.children.map((node, index) => renderNode(node, String(index), options))}</>;
});

const StreamingMessageInner = forwardRef<HTMLElement, StreamingMessageProps>(
  function StreamingMessage(
    {
      content,
      isStreaming = false,
      citations,
      onCitationClick,
      codeTheme,
      renderCodeBlock,
      allowHtml = false,
      error,
      onRetry,
      className,
      ...rest
    },
    ref,
  ) {
    const displayed = useFrameBatchedContent(content, isStreaming);
    const [parser] = useState(() => new MarkdownBlockParser());
    const blocks = parser.parse(displayed, allowHtml);
    const citationMap = useMemo(
      () =>
        citations ? new Map(citations.map((citation) => [citation.index, citation])) : undefined,
      [citations],
    );
    const light = codeTheme?.light;
    const dark = codeTheme?.dark;
    const stableCodeTheme = useMemo(
      () => (light !== undefined && dark !== undefined ? { light, dark } : undefined),
      [light, dark],
    );
    const state = error ? "error" : isStreaming ? "streaming" : "complete";

    return (
      <article
        {...rest}
        ref={ref}
        className={cn("avrel-streaming-message", className)}
        data-avrel-component="streaming-message"
        data-state={state}
        aria-busy={isStreaming || undefined}
      >
        {blocks.map((block, index) => {
          const last = index === blocks.length - 1;
          return (
            <MarkdownBlockView
              key={block.key}
              block={block}
              citations={citationMap}
              onCitationClick={onCitationClick}
              codeTheme={stableCodeTheme}
              renderCodeBlock={renderCodeBlock}
              openFence={last && block.openFence}
              isStreaming={last && isStreaming}
            />
          );
        })}
        {isStreaming && !error ? (
          <span className="avrel-streaming-message__caret" aria-hidden="true" />
        ) : null}
        {error ? (
          <div className="avrel-streaming-message__error" role="alert">
            <span>{error}</span>
            {onRetry ? (
              <Button size="sm" onClick={onRetry}>
                Retry
              </Button>
            ) : null}
          </div>
        ) : null}
      </article>
    );
  },
);

export const StreamingMessage = memo(StreamingMessageInner);

export { CodeBlock, HighlightedCode, type CodeBlockProps } from "./code-block.js";
export type { CodeTheme } from "./highlighter.js";
