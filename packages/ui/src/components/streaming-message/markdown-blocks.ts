import type { Element, ElementContent, Root as HastRoot, RootContent } from "hast";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { type Options as SanitizeSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

export interface MarkdownBlock {
  readonly key: number;
  readonly source: string;
  readonly tree: HastRoot;
  /** True when this block ends inside an unclosed fenced code block. */
  readonly openFence: boolean;
}

export interface MarkdownParseStats {
  /** Number of block parses performed by the most recent update. */
  readonly parsedBlocks: number;
  readonly parsedCharacters: number;
  readonly totalParsedBlocks: number;
}

const elements = [
  "p",
  "br",
  "hr",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "strong",
  "em",
  "del",
  "s",
  "blockquote",
  "ul",
  "ol",
  "li",
  "pre",
  "code",
  "a",
  "img",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "input",
  "sup",
  "sub",
  "b",
  "i",
  "u",
  "kbd",
  "mark",
  "span",
  "div",
  "details",
  "summary",
  "section",
  "abbr",
];

export const strictSanitizeSchema: SanitizeSchema = {
  tagNames: elements,
  attributes: {
    "*": ["title"],
    a: ["href", "title"],
    img: ["src", "alt", "title"],
    code: [["className", /^language-[a-zA-Z0-9_+#.-]+$/]],
    ol: ["start"],
    li: [],
    th: ["align"],
    td: ["align"],
    input: [["type", "checkbox"], "checked", "disabled"],
    section: [["className", "footnotes"]],
  },
  protocols: {
    href: ["http", "https", "mailto"],
    src: ["http", "https"],
  },
  strip: [
    "script",
    "style",
    "iframe",
    "object",
    "embed",
    "template",
    "noscript",
    "svg",
    "math",
    "form",
    "textarea",
    "select",
    "button",
    "link",
    "meta",
  ],
  ancestors: {},
  clobber: [],
  clobberPrefix: "",
  required: {},
  allowComments: false,
  allowDoctypes: false,
};

export function sanitizeUrl(value: unknown, kind: "link" | "image" = "link"): string | undefined {
  if (typeof value !== "string") return undefined;
  const url = value.trim();
  if (!url) return undefined;
  for (let i = 0; i < url.length; i++) {
    const code = url.charCodeAt(i);
    if (code <= 32 || code === 127) return undefined;
  }
  const match = /^([a-z][a-z0-9+.-]*):/i.exec(url);
  if (!match) return undefined;
  const protocol = match[1]!.toLowerCase();
  if (protocol !== "http" && protocol !== "https" && !(kind === "link" && protocol === "mailto")) {
    return undefined;
  }
  try {
    const parsed = new URL(url);
    if ((protocol === "http" || protocol === "https") && !parsed.hostname) return undefined;
    return url;
  } catch {
    return undefined;
  }
}

function cleanTree(parent: HastRoot | Element): void {
  const kept: Array<RootContent | ElementContent> = [];
  for (const child of parent.children as Array<RootContent | ElementContent>) {
    if (child.type === "text") {
      kept.push(child);
      continue;
    }
    if (child.type !== "element") continue;
    cleanTree(child);
    if (child.tagName === "a") {
      const href = sanitizeUrl(child.properties.href);
      if (href) child.properties.href = href;
      else delete child.properties.href;
    }
    if (child.tagName === "img") {
      const src = sanitizeUrl(child.properties.src, "image");
      if (!src) {
        const alt = child.properties.alt;
        if (typeof alt === "string" && alt) kept.push({ type: "text", value: alt });
        continue;
      }
      child.properties.src = src;
    }
    if (child.tagName === "input") {
      child.properties = {
        type: "checkbox",
        checked: Boolean(child.properties.checked),
        disabled: true,
      };
    }
    kept.push(child);
  }
  parent.children = kept as never;
}

const markdown = unified().use(remarkParse).use(remarkGfm);
const plainPipeline = unified()
  .use(remarkRehype, { allowDangerousHtml: false })
  .use(rehypeSanitize, strictSanitizeSchema);
const htmlPipeline = unified()
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeRaw)
  .use(rehypeSanitize, strictSanitizeSchema);

interface Fence {
  char: string;
  length: number;
}

function scanFence(line: string, fence: Fence | null): Fence | null {
  const text = line.endsWith("\r") ? line.slice(0, -1) : line;
  if (fence) {
    const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(text);
    if (close && close[1]![0] === fence.char && close[1]!.length >= fence.length) return null;
    return fence;
  }
  const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text);
  if (open) {
    const marker = open[1]!;
    if (marker[0] === "`" && open[2]!.includes("`")) return null;
    return { char: marker[0]!, length: marker.length };
  }
  return null;
}

function fenceState(source: string): Fence | null {
  let fence: Fence | null = null;
  for (const line of source.split("\n")) fence = scanFence(line, fence);
  return fence;
}

const LIST_START = /^ {0,3}(?:[-+*]|\d{1,9}[.)])(?:[ \t]|$)/;
const REFERENCE = /^ {0,3}\[[^\]\n]+\]:/m;

/**
 * Incremental block parser. Completed blocks retain object identity across appends;
 * only the trailing active block is parsed again.
 */
export class MarkdownBlockParser {
  private source = "";
  private allowHtml = false;
  private initialized = false;
  private completed: MarkdownBlock[] = [];
  private tailStart = 0;
  private blocks: readonly MarkdownBlock[] = [];
  private globalReferences = false;
  private totalParsedBlocks = 0;
  private stats: MarkdownParseStats = {
    parsedBlocks: 0,
    parsedCharacters: 0,
    totalParsedBlocks: 0,
  };

  getStats(): MarkdownParseStats {
    return this.stats;
  }

  parse(source: string, allowHtml = false): readonly MarkdownBlock[] {
    if (this.initialized && source === this.source && allowHtml === this.allowHtml) {
      return this.blocks;
    }
    const append =
      this.initialized && allowHtml === this.allowHtml && source.startsWith(this.source);
    if (!append) {
      this.completed = [];
      this.tailStart = 0;
      this.globalReferences = false;
    }

    // Reference definitions and footnotes can affect earlier blocks.
    const checkFrom = append ? Math.max(0, this.source.lastIndexOf("\n") + 1) : 0;
    const added = source.slice(checkFrom);
    if (
      !this.globalReferences &&
      (REFERENCE.test(added) || (allowHtml && /<[a-zA-Z!]/.test(added)))
    ) {
      this.globalReferences = true;
      this.completed = [];
      this.tailStart = 0;
    }

    let parsedBlocks = 0;
    let parsedCharacters = 0;
    const make = (start: number, end: number): MarkdownBlock => {
      const text = source.slice(start, end);
      const mdast = markdown.parse(text);
      const pipeline = allowHtml ? htmlPipeline : plainPipeline;
      const tree = pipeline.runSync(mdast) as HastRoot;
      cleanTree(tree);
      parsedBlocks++;
      parsedCharacters += text.length;
      return { key: start, source: text, tree, openFence: fenceState(text) !== null };
    };

    const next: MarkdownBlock[] = [];
    if (this.globalReferences) {
      if (source.length > 0) next.push(make(0, source.length));
    } else {
      let start = this.tailStart;
      let fence: Fence | null = null;
      let lineStart = start;
      let pendingBlank = false;
      let isList = false;
      let sawContent = false;

      while (lineStart < source.length) {
        const newline = source.indexOf("\n", lineStart);
        const lineEnd = newline === -1 ? source.length : newline;
        const line = source.slice(lineStart, lineEnd).replace(/\r$/, "");
        const blank = line.trim() === "";

        if (!fence && blank) {
          if (sawContent) pendingBlank = true;
        } else {
          if (pendingBlank && !fence) {
            const continuation = isList && (LIST_START.test(line) || /^[ \t]/.test(line));
            if (!continuation) {
              this.completed.push(make(start, lineStart));
              start = lineStart;
              sawContent = false;
              isList = false;
            }
            pendingBlank = false;
          }
          if (!sawContent) {
            sawContent = true;
            isList = LIST_START.test(line);
          }
          if (newline !== -1 || fence === null) {
            // A closing fence is only final once its line is complete; an incomplete
            // opening fence is still treated as open by the renderer.
            fence = scanFence(line, fence);
          }
        }
        if (newline === -1) break;
        lineStart = newline + 1;
      }
      this.tailStart = start;
      next.push(...this.completed);
      if (start < source.length) next.push(make(start, source.length));
    }

    this.source = source;
    this.allowHtml = allowHtml;
    this.initialized = true;
    this.blocks = next;
    this.totalParsedBlocks += parsedBlocks;
    this.stats = { parsedBlocks, parsedCharacters, totalParsedBlocks: this.totalParsedBlocks };
    return next;
  }
}
