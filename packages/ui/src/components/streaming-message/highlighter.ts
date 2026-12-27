import { createHighlighterCore, type HighlighterCore, type ThemeInput } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { bundledLanguages } from "shiki/langs";
import { bundledThemes } from "shiki/themes";

export interface HighlightToken {
  content: string;
  kind?: "keyword" | "string" | "comment" | "number" | "function" | "type";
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
      themes: [bundledThemes["github-light"](), bundledThemes["github-dark"]()],
      langs: [],
      engine: createJavaScriptRegexEngine({ forgiving: true }),
    }).catch((error: unknown) => {
      highlighterPromise = undefined;
      throw error;
    });
  }
  return highlighterPromise;
}

function classify(scopes: readonly string[]): HighlightToken["kind"] {
  for (let i = scopes.length - 1; i >= 0; i--) {
    const scope = scopes[i]!;
    if (scope.startsWith("comment")) return "comment";
    if (scope.startsWith("string")) return "string";
    if (scope.startsWith("constant.numeric") || scope.startsWith("constant.language"))
      return "number";
    if (scope.startsWith("entity.name.function") || scope.startsWith("support.function"))
      return "function";
    if (
      scope.startsWith("entity.name.type") ||
      scope.startsWith("entity.name.class") ||
      scope.startsWith("support.type") ||
      scope.startsWith("support.class")
    )
      return "type";
    if (scope.startsWith("keyword") || scope.startsWith("storage")) return "keyword";
  }
  return undefined;
}

async function ensureTheme(highlighter: HighlighterCore, name: string): Promise<void> {
  if (highlighter.getLoadedThemes().includes(name)) return;
  if (!Object.prototype.hasOwnProperty.call(bundledThemes, name)) {
    throw new Error(`Unknown syntax theme: ${name}`);
  }
  const theme = await bundledThemes[name as keyof typeof bundledThemes]();
  await highlighter.loadTheme(theme.default as ThemeInput);
}

export async function highlightCode(
  code: string,
  language: string,
  codeTheme?: CodeTheme,
): Promise<HighlightToken[][] | null> {
  const lang = language.toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(bundledLanguages, lang)) return null;

  // Serialize loads so concurrent code blocks share one highlighter safely.
  const task = queue.then(async () => {
    const highlighter = await getHighlighter();
    if (!highlighter.getLoadedLanguages().includes(lang)) {
      const load = bundledLanguages[lang as keyof typeof bundledLanguages];
      await highlighter.loadLanguage(await load());
    }
    const light = codeTheme?.light ?? "github-light";
    const dark = codeTheme?.dark ?? "github-dark";
    await ensureTheme(highlighter, light);
    await ensureTheme(highlighter, dark);
    const result = highlighter.codeToTokens(code, {
      lang,
      themes: { light, dark },
      includeExplanation: true,
    });
    return result.tokens.map((line) =>
      line.flatMap((token): HighlightToken[] => {
        if (codeTheme) {
          const style = token.htmlStyle as Record<string, string> | undefined;
          return [
            {
              content: token.content,
              ...(style?.color ? { light: style.color } : {}),
              ...(style?.["--shiki-dark"] ? { dark: style["--shiki-dark"] } : {}),
            },
          ];
        }
        if (token.explanation && token.explanation.length > 0) {
          return token.explanation.map((part) => {
            const kind = classify(part.scopes.map((scope) => scope.scopeName));
            return { content: part.content, ...(kind ? { kind } : {}) };
          });
        }
        return [{ content: token.content }];
      }),
    );
  });
  queue = task.catch(() => undefined);
  return task;
}
