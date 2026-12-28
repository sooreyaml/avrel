import { createHighlighterCore, type HighlighterCore, type ThemeInput } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { bundledLanguages } from "shiki/langs";
import { bundledThemes } from "shiki/themes";

export type HighlightKind =
  | "keyword"
  | "string"
  | "comment"
  | "number"
  | "function"
  | "type"
  | "variable"
  | "operator"
  | "plain";

export interface HighlightToken {
  content: string;
  kind?: HighlightKind;
  light?: string;
  dark?: string;
}

export interface CodeTheme {
  light: string;
  dark: string;
}

let highlighterPromise: Promise<HighlighterCore> | undefined;
let queue: Promise<unknown> = Promise.resolve();

function getHighlighter(): Promise<HighlighterCore> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighterCore({
      themes: [bundledThemes["one-dark-pro"]()],
      langs: [],
      engine: createJavaScriptRegexEngine({ forgiving: true }),
    }).catch((error: unknown) => {
      highlighterPromise = undefined;
      throw error;
    });
  }
  return highlighterPromise;
}

const ALIASES: Readonly<Record<string, string>> = {
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  shellscript: "bash",
  terminal: "bash",
  py: "python",
  python3: "python",
  ts: "typescript",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  htm: "html",
  md: "markdown",
  yml: "yaml",
  patch: "diff",
};

function normalizeLanguage(language: string): string {
  const lang = language.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(ALIASES, lang) ? ALIASES[lang]! : lang;
}

function is(scope: string, prefix: string): boolean {
  return scope === prefix || scope.startsWith(prefix + ".");
}

function any(scope: string, ...prefixes: string[]): boolean {
  return prefixes.some((prefix) => is(scope, prefix));
}

function classify(scopes: readonly string[], content: string): HighlightKind | undefined {
  // Comments win over everything nested inside them.
  if (scopes.some((scope) => is(scope, "comment"))) return "comment";
  if (scopes.some((scope) => is(scope, "string.regexp"))) return "operator";
  for (let i = scopes.length - 1; i >= 0; i--) {
    const scope = scopes[i]!;
    if (scope.startsWith("meta.") && !scope.startsWith("meta.function-call")) {
      // Generic container scopes do not carry a color of their own.
      if (!any(scope, "meta.diff.header", "meta.diff.range")) continue;
    }
    if (scope.startsWith("meta.function-call")) continue;

    if (any(scope, "string.regexp", "constant.character.escape", "constant.character.format"))
      return "operator";
    if (
      any(
        scope,
        "support.type.property-name",
        "variable.other.property",
        "variable.object.property",
        "meta.object-literal.key",
        "entity.name.tag",
        "entity.name.label",
      )
    )
      return "variable";
    if (any(scope, "support.class.component", "entity.name.type", "entity.name.class"))
      return "type";
    if (
      any(
        scope,
        "entity.other.attribute-name.pseudo-class",
        "entity.other.attribute-name.pseudo-element",
      )
    )
      return "function";
    if (any(scope, "entity.other.attribute-name.class", "entity.other.attribute-name.id"))
      return "type";
    if (any(scope, "entity.other.attribute-name", "constant.other.option")) return "number";

    if (any(scope, "markup.heading", "entity.name.section")) return "variable";
    if (any(scope, "markup.inline.raw", "markup.raw", "markup.fenced_code.block")) return "string";
    if (any(scope, "markup.underline.link", "string.other.link")) return "function";
    if (any(scope, "markup.bold", "markup.italic")) return "keyword";
    if (any(scope, "markup.list", "markup.quote")) {
      if (scope.startsWith("markup.list")) continue;
      // Quoted Markdown remains readable; only its marker is muted.
      return "plain";
    }
    if (any(scope, "punctuation.definition.list", "punctuation.definition.quote"))
      return "operator";
    if (any(scope, "markup.inserted")) return "string";
    if (any(scope, "markup.deleted")) return "variable";
    if (any(scope, "markup.changed", "meta.diff.header", "meta.diff.range")) return "function";
    if (scope.startsWith("fenced_code.block.language")) return "type";

    if (any(scope, "punctuation.definition.template-expression", "punctuation.section.embedded"))
      return "operator";
    if (scope.startsWith("punctuation.definition.variable")) return "variable";
    if (scope.startsWith("punctuation.definition.tag")) return "plain";
    if (scope.startsWith("punctuation.definition.keyword")) continue;

    if (any(scope, "string")) return "string";
    if (any(scope, "constant.character.entity")) return "operator";
    if (any(scope, "constant", "const.language", "support.constant", "variable.other.enummember"))
      return "number";

    if (
      any(
        scope,
        "entity.name.function",
        "entity.name.command",
        "support.function",
        "variable.function",
        "support.macro",
        "entity.name.function",
      )
    )
      return "function";
    if (
      any(
        scope,
        "support.type",
        "support.class",
        "entity.other.inherited-class",
        "entity.name.namespace",
        "entity.name.module",
        "support.module",
        "storage.type.primitive",
      )
    )
      return "type";

    if (scope.startsWith("storage.type.function.arrow")) return "operator";
    if (scope.startsWith("storage.type.string")) return "string";
    if (any(scope, "keyword.operator")) {
      if (/^[A-Za-z]+$/.test(content.trim())) return "keyword";
      return "operator";
    }
    if (scope.startsWith("keyword.other.unit")) return "number";
    if (any(scope, "keyword", "storage")) return "keyword";

    if (any(scope, "variable.other.constant")) {
      return /^[A-Z][A-Z0-9_]+$/.test(content) ? "number" : "variable";
    }
    if (any(scope, "variable", "support.variable")) return "variable";

    if (
      any(
        scope,
        "punctuation.separator.statement",
        "punctuation.separator.shell",
        "punctuation.separator.pipe",
      )
    )
      return "operator";
    if (scope.startsWith("punctuation.definition.string")) return "string";
  }
  return undefined;
}

async function ensureTheme(highlighter: HighlighterCore, name: string): Promise<void> {
  if (highlighter.getLoadedThemes().includes(name)) return;
  if (!Object.prototype.hasOwnProperty.call(bundledThemes, name)) {
    throw new Error("Unknown syntax theme: " + name);
  }
  const theme = await bundledThemes[name as keyof typeof bundledThemes]();
  await highlighter.loadTheme(theme.default as ThemeInput);
}

function hasLanguage(lang: string): lang is keyof typeof bundledLanguages {
  return Object.prototype.hasOwnProperty.call(bundledLanguages, lang);
}

async function ensureLanguage(highlighter: HighlighterCore, language: string): Promise<void> {
  const lang = normalizeLanguage(language);
  if (!hasLanguage(lang)) return;
  const loaded = highlighter.getLoadedLanguages() as string[];
  if (loaded.includes(lang)) return;
  await highlighter.loadLanguage(await bundledLanguages[lang]());
}

async function ensureEmbedded(
  highlighter: HighlighterCore,
  code: string,
  lang: string,
): Promise<void> {
  const embedded = new Set<string>();
  if (lang === "markdown" || lang === "mdx") {
    for (const match of code.matchAll(/^\s*(?:\x60{3,}|~{3,})\s*([\w+-]+)/gm)) {
      if (match[1]) embedded.add(normalizeLanguage(match[1]));
    }
  }
  if (lang === "html") {
    if (/<script\b/i.test(code)) embedded.add("javascript");
    if (/<style\b/i.test(code)) embedded.add("css");
  }
  for (const item of embedded) {
    if (item === lang || !hasLanguage(item)) continue;
    try {
      await ensureLanguage(highlighter, item);
    } catch {
      // The surrounding document can still render if an embedded grammar is unavailable.
    }
  }
}

function mergeTokens(tokens: HighlightToken[]): HighlightToken[] {
  const merged: HighlightToken[] = [];
  for (const token of tokens) {
    const previous = merged[merged.length - 1];
    if (
      previous &&
      previous.kind === token.kind &&
      previous.light === token.light &&
      previous.dark === token.dark
    ) {
      previous.content += token.content;
    } else {
      merged.push({ ...token });
    }
  }
  return merged;
}

export async function highlightCode(
  code: string,
  language: string,
  codeTheme?: CodeTheme,
): Promise<HighlightToken[][] | null> {
  const lang = normalizeLanguage(language);
  if (!hasLanguage(lang)) return null;

  // Serialize loads so concurrent code blocks share one highlighter safely.
  const task = queue.then(async () => {
    const highlighter = await getHighlighter();
    await ensureLanguage(highlighter, lang);
    await ensureEmbedded(highlighter, code, lang);
    if (!codeTheme) {
      // Read grammar scopes directly: Shiki's explanation mapping can throw or
      // misalign tokens, notably for TypeScript in WebKit.
      if (["text", "txt", "plain", "plaintext", "ansi"].includes(lang)) {
        return code.split("\n").map((line) => (line ? [{ content: line }] : []));
      }
      const grammar = highlighter.getLanguage(lang);
      let state: Parameters<typeof grammar.tokenizeLine>[1] = null;
      return code.split("\n").map((line) => {
        const contentLine = line.endsWith("\r") ? line.slice(0, -1) : line;
        if (!contentLine) return line ? [{ content: line }] : [];
        const result = grammar.tokenizeLine(contentLine, state, 500);
        state = result.ruleStack;
        const tokens: HighlightToken[] = [];
        let offset = 0;
        for (const token of result.tokens) {
          const start = Math.max(offset, Math.min(token.startIndex, contentLine.length));
          const end = Math.max(start, Math.min(token.endIndex, contentLine.length));
          if (start > offset) tokens.push({ content: contentLine.slice(offset, start) });
          if (end > start) {
            const content = contentLine.slice(start, end);
            const kind = classify(token.scopes, content);
            tokens.push({ content, ...(kind ? { kind } : {}) });
          }
          offset = end;
        }
        if (offset < line.length) tokens.push({ content: line.slice(offset) });
        return mergeTokens(tokens);
      });
    }
    const light = codeTheme.light;
    const dark = codeTheme.dark;
    await ensureTheme(highlighter, light);
    await ensureTheme(highlighter, dark);
    const result = highlighter.codeToTokens(code, {
      lang,
      themes: { light, dark },
    });
    return result.tokens.map((line) =>
      line.map((token): HighlightToken => {
        const style = token.htmlStyle as Record<string, string> | undefined;
        return {
          content: token.content,
          ...(style?.color ? { light: style.color } : {}),
          ...(style?.["--shiki-dark"] ? { dark: style["--shiki-dark"] } : {}),
        };
      }),
    );
  });
  queue = task.catch(() => undefined);
  return task;
}
