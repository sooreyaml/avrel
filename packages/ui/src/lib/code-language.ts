const EXTENSIONS: Readonly<Record<string, string>> = {
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsx: "tsx",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "jsx",
  py: "python",
  json: "json",
  jsonl: "json",
  jsonc: "jsonc",
  sh: "bash",
  bash: "bash",
  zsh: "bash",
  css: "css",
  scss: "scss",
  html: "html",
  htm: "html",
  md: "markdown",
  markdown: "markdown",
  mdx: "mdx",
  yml: "yaml",
  yaml: "yaml",
  diff: "diff",
  patch: "diff",
  sql: "sql",
  go: "go",
  rs: "rust",
};

/** Infer a syntax language from a filename extension. */
export function languageFromFilename(filename?: string | null): string {
  if (!filename) return "";
  const clean = filename.trim().split(/[\t ]/)[0] ?? "";
  const base = clean.split("/").pop() ?? "";
  const dot = base.lastIndexOf(".");
  if (dot < 0) return "";
  const extension = base.slice(dot + 1).toLowerCase();
  return Object.prototype.hasOwnProperty.call(EXTENSIONS, extension) ? EXTENSIONS[extension]! : "";
}
