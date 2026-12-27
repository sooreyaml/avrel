import path from "node:path";
import type { AvrelConfig, PlannedWrite, Theme } from "./config.js";
import { readText } from "./fs.js";
import { relativeImport, type RenderedFile } from "./render.js";

const IMPORT_START = "/* avrel:imports:start */";
const IMPORT_END = "/* avrel:imports:end */";
const THEME_START = "/* avrel:theme:start";
const THEME_END = "/* avrel:theme:end */";

export function isThemeFile(file: Pick<RenderedFile, "owner" | "css">): boolean {
  return file.css && (file.owner === "avrel-tokens" || file.owner.startsWith("theme-"));
}

function extract(
  text: string,
  startMarker: string,
  endMarker: string,
): { start: number; end: number; body: string } | undefined {
  const start = text.indexOf(startMarker);
  if (start < 0) return undefined;
  const endMarkerAt = text.indexOf(endMarker, start);
  if (endMarkerAt < 0) throw new Error("Unterminated Avrel block in stylesheet: " + startMarker);
  const lineEnd = text.indexOf("\n", start);
  const bodyStart = lineEnd < 0 ? start : lineEnd + 1;
  let end = endMarkerAt + endMarker.length;
  if (text.charAt(end) === "\n") end += 1;
  return { start, end, body: text.slice(bodyStart, endMarkerAt) };
}

export function readInjectedTheme(
  cwd: string,
  config: AvrelConfig,
): { theme: string; content: string } | undefined {
  const text = readText(cwd, config.tailwind.css);
  if (text === undefined) return undefined;
  const block = extract(text, THEME_START, THEME_END);
  if (!block) return undefined;
  const header = text.slice(block.start, text.indexOf("\n", block.start));
  const match = /avrel:theme:start ([a-z]+)/.exec(header);
  return { theme: match?.[1] ?? config.theme, content: block.body };
}

/** Remove Tailwind v4-only @theme blocks for Tailwind v3 and plain CSS projects. */
export function adaptCss(css: string, tailwind: 0 | 3 | 4): string {
  if (tailwind === 4) return css;
  let output = "";
  let i = 0;
  while (i < css.length) {
    const match = /@theme\b[^{]*\{/g;
    match.lastIndex = i;
    const found = match.exec(css);
    if (!found) {
      output += css.slice(i);
      break;
    }
    output += css.slice(i, found.index);
    let depth = 1;
    let j = found.index + found[0].length;
    while (j < css.length && depth > 0) {
      if (css[j] === "{") depth += 1;
      else if (css[j] === "}") depth -= 1;
      j += 1;
    }
    i = j;
    if (css[i] === "\n") i += 1;
  }
  return output.trimEnd() + "\n";
}

export function combineTheme(files: readonly RenderedFile[], config: AvrelConfig): string {
  const ordered = [...files].filter(isThemeFile).sort((a, b) => {
    const rank = (f: RenderedFile): number => (f.owner === "avrel-tokens" ? 0 : 1);
    return rank(a) - rank(b);
  });
  return adaptCss(
    ordered.map((f) => f.content.trimEnd() + "\n").join("\n"),
    config.tailwind.version,
  );
}

function cssRank(file: string): number {
  if (file.includes("/_primitives/")) return 0;
  return 1;
}

export function planStyles(
  cwd: string,
  config: AvrelConfig,
  files: readonly RenderedFile[],
  options: { replaceTheme?: boolean; theme?: Theme } = {},
): PlannedWrite | undefined {
  const cssPath = config.tailwind.css;
  const original = readText(cwd, cssPath);
  let text = original ?? defaultCss(config);

  const themeFiles = files.filter(isThemeFile);
  if (themeFiles.length > 0) {
    const theme = options.theme ?? config.theme;
    const content = combineTheme(themeFiles, config);
    const existing = extract(text, THEME_START, THEME_END);
    const block = THEME_START + " " + theme + " */\n" + content + THEME_END + "\n";
    if (!existing) {
      text = text.trimEnd() + (text.trimEnd() ? "\n\n" : "") + block;
    } else if (options.replaceTheme) {
      text = text.slice(0, existing.start) + block + text.slice(existing.end);
    }
  }

  const existingImports = extract(text, IMPORT_START, IMPORT_END);
  const imports = new Map<string, string>();
  if (existingImports) {
    for (const line of existingImports.body.split("\n")) {
      const match = /^@import\s+"([^"]+)";\s*$/.exec(line.trim());
      if (match?.[1]) {
        const resolved = path.posix.normalize(
          path.posix.join(path.posix.dirname(cssPath), match[1]),
        );
        imports.set(resolved, match[1]);
      }
    }
  }
  for (const file of files) {
    if (file.css && !isThemeFile(file)) imports.set(file.path, relativeImport(cssPath, file.path));
  }

  const sourceLine =
    config.tailwind.version === 4
      ? '@source "' + relativeImport(cssPath, config.paths.components) + '";'
      : undefined;

  if (imports.size > 0 || sourceLine) {
    const sorted = [...imports.entries()].sort(
      ([a], [b]) => cssRank(a) - cssRank(b) || (a < b ? -1 : a > b ? 1 : 0),
    );
    const lines = sorted.map(([, spec]) => '@import "' + spec + '";');
    if (sourceLine) lines.push(sourceLine);
    const block = IMPORT_START + "\n" + lines.join("\n") + "\n" + IMPORT_END + "\n";
    if (existingImports) {
      text = text.slice(0, existingImports.start) + block + text.slice(existingImports.end);
    } else {
      const at = importInsertionPoint(text);
      text = text.slice(0, at) + block + text.slice(at);
    }
  }

  if (text === original) return undefined;
  return { path: cssPath, content: text };
}

function defaultCss(config: AvrelConfig): string {
  if (config.tailwind.version === 4) return '@import "tailwindcss";\n';
  if (config.tailwind.version === 3)
    return "@tailwind base;\n@tailwind components;\n@tailwind utilities;\n";
  return "";
}

function importInsertionPoint(text: string): number {
  // Keep @charset and existing leading @import statements before Avrel imports.
  const lines = text.split(/(?<=\n)/);
  let offset = 0;
  let insertion = 0;
  let inComment = false;
  for (const line of lines) {
    const trimmed = line.trim();
    offset += line.length;
    if (inComment) {
      if (trimmed.includes("*/")) inComment = false;
      continue;
    }
    if (trimmed === "") continue;
    if (trimmed.startsWith("/*")) {
      if (!trimmed.includes("*/")) inComment = true;
      continue;
    }
    if (
      trimmed.startsWith("@charset") ||
      trimmed.startsWith("@import") ||
      /^@layer\s+[^;{]+;$/.test(trimmed)
    ) {
      insertion = offset;
      continue;
    }
    break;
  }
  return insertion;
}

/** Make sure the application entry point loads the global stylesheet. */
export function planEntryStyles(
  cwd: string,
  config: AvrelConfig,
): { write?: PlannedWrite; warning?: string } {
  const candidates =
    config.framework === "next"
      ? [
          "app/layout.tsx",
          "src/app/layout.tsx",
          "app/layout.jsx",
          "src/app/layout.jsx",
          "pages/_app.tsx",
          "src/pages/_app.tsx",
        ]
      : [
          "src/main.tsx",
          "src/main.ts",
          "src/main.jsx",
          "src/main.js",
          "src/index.tsx",
          "src/index.jsx",
          "src/index.ts",
        ];
  const entry = candidates.find((candidate) => readText(cwd, candidate) !== undefined);
  if (!entry) {
    return {
      warning:
        "Import " +
        config.tailwind.css +
        " from your application entry point to load Avrel styles.",
    };
  }
  const text = readText(cwd, entry) ?? "";
  const spec = relativeImport(entry, config.tailwind.css);
  const withoutExt = spec.replace(/\.css$/, "");
  const importPattern =
    /(?:import\s+(?:[^'";]*?\s+from\s+)?|require\s*\(\s*)["']([^"']+\.css)["']/g;
  for (const match of text.matchAll(importPattern)) {
    const imported = match[1];
    if (!imported) continue;
    if (imported === spec || imported === withoutExt) return {};
    if (imported.startsWith(".")) {
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(entry), imported));
      if (resolved === config.tailwind.css) return {};
    }
  }
  const statement = 'import "' + spec + '";\n';
  const directive = /^(\s*["']use client["'];?\s*\n)/.exec(text);
  const prefix = directive?.[1] ?? "";
  const content = prefix + statement + text.slice(prefix.length);
  return { write: { path: entry, content } };
}
