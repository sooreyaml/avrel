import path from "node:path";
import type { AvrelConfig } from "./config.js";
import { normalizeRelative, safePath, toPosix } from "./fs.js";
import type { RegistryFile, RegistryItem } from "./registry.js";
import { parseSource } from "./vite.js";

export interface RenderedFile {
  path: string;
  content: string;
  owner: string;
  css: boolean;
}

export function destination(
  file: Pick<RegistryFile, "path" | "target" | "type">,
  config: AvrelConfig,
): string {
  const target = file.target ?? file.path;
  if (target === "@lib/utils.ts") return normalizeRelative(config.paths.utils);
  if (target.startsWith("@components/avrel/")) {
    return normalizeRelative(
      path.posix.join(config.paths.components, target.slice("@components/avrel/".length)),
    );
  }
  if (target.startsWith("@lib/")) {
    return normalizeRelative(path.posix.join(config.paths.lib, target.slice("@lib/".length)));
  }
  if (target.startsWith("@components/")) {
    // Generic shadcn component target: place it under the configured Avrel components directory.
    return normalizeRelative(
      path.posix.join(config.paths.components, target.slice("@components/".length)),
    );
  }
  if (target.startsWith("~/")) return normalizeRelative(target.slice(2));
  if (file.target) return normalizeRelative(target);
  const base = path.posix.basename(normalizeRelative(target));
  return normalizeRelative(
    path.posix.join(
      file.type === "registry:lib" ? config.paths.lib : config.paths.components,
      base,
    ),
  );
}

export function rewriteAliases(content: string, filename: string, config: AvrelConfig): string {
  if (!/\.(tsx?|jsx?|mjs|cjs)$/.test(filename)) return content;
  let ast: ReturnType<typeof parseSource>;
  try {
    ast = parseSource(content);
  } catch (error) {
    throw new Error(
      "Failed to parse " +
        filename +
        ": " +
        (error instanceof Error ? error.message : String(error)),
      { cause: error },
    );
  }
  const edits: Array<{ start: number; end: number; value: string }> = [];
  const map = (spec: string): string => {
    if (spec === "@/lib/utils") return config.aliases.utils;
    if (spec === "@/components/avrel") return config.aliases.components;
    if (spec.startsWith("@/components/avrel/"))
      return config.aliases.components + spec.slice("@/components/avrel".length);
    if (spec.startsWith("@/lib/")) return config.aliases.lib + spec.slice("@/lib".length);
    return spec;
  };
  const record = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const n = node as Record<string, unknown>;
    let value: unknown;
    if (n.type === "StringLiteral") value = n.value;
    if (
      n.type === "TemplateLiteral" &&
      Array.isArray(n.expressions) &&
      n.expressions.length === 0
    ) {
      const quasis = n.quasis as Array<{ value?: { cooked?: string } }> | undefined;
      value = quasis?.[0]?.value?.cooked;
    }
    if (typeof value !== "string" || typeof n.start !== "number" || typeof n.end !== "number")
      return;
    const next = map(value);
    if (next !== value) edits.push({ start: n.start, end: n.end, value: JSON.stringify(next) });
  };
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const child of value) walk(child);
      return;
    }
    if (!value || typeof value !== "object") return;
    const n = value as Record<string, unknown>;
    switch (n.type) {
      case "ImportDeclaration":
      case "ExportNamedDeclaration":
      case "ExportAllDeclaration":
      case "ImportExpression":
        record(n.source);
        break;
      case "TSImportType":
        record(n.source ?? n.argument);
        break;
      case "TSExternalModuleReference":
        record(n.expression);
        break;
      case "CallExpression": {
        const callee = n.callee as Record<string, unknown> | undefined;
        if (
          callee &&
          (callee.type === "Import" ||
            (callee.type === "Identifier" && callee.name === "require")) &&
          Array.isArray(n.arguments)
        ) {
          record(n.arguments[0]);
        }
        break;
      }
    }
    for (const [key, child] of Object.entries(n)) {
      if (
        key === "loc" ||
        key === "tokens" ||
        key === "comments" ||
        key === "start" ||
        key === "end"
      )
        continue;
      if (child && typeof child === "object") walk(child);
    }
  };
  walk(ast);
  let output = content;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    output = output.slice(0, edit.start) + edit.value + output.slice(edit.end);
  }
  return output;
}

export function selectedThemeItem(config: AvrelConfig): string {
  return "theme-" + config.theme;
}

/**
 * Render files owned by each resolved item. Self-contained payloads embed their dependencies
 * for shadcn; ownership metadata lets Avrel install each file once and substitute themes.
 */
export function renderItems(
  cwd: string,
  items: readonly RegistryItem[],
  config: AvrelConfig,
  options: { only?: ReadonlySet<string> } = {},
): RenderedFile[] {
  const output = new Map<string, RenderedFile>();
  const resolvedNames = new Set(items.map((item) => item.name));
  for (const item of items) {
    const owners = item.meta?.avrel?.owners ?? {};
    for (const file of item.files) {
      const key = file.target ?? file.path;
      const owner = owners[key] ?? item.name;
      if (owner !== item.name && resolvedNames.has(owner)) continue;
      // A self-contained component embeds the default theme. Never install that theme
      // when the resolved closure substituted the user's selected theme.
      if (
        owner !== item.name &&
        owner.startsWith("theme-") &&
        owner !== selectedThemeItem(config) &&
        !resolvedNames.has(owner)
      ) {
        continue;
      }
      if (options.only && !options.only.has(owner)) continue;
      const dest = destination(file, config);
      safePath(cwd, dest);
      const content = rewriteAliases(file.content, dest, config);
      const previous = output.get(dest);
      if (previous && previous.content !== content)
        throw new Error("Conflicting registry files target the same path: " + dest);
      output.set(dest, { path: dest, content, owner, css: dest.endsWith(".css") });
    }
  }
  return [...output.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

export function relativeImport(fromFile: string, target: string): string {
  let rel = toPosix(path.posix.relative(path.posix.dirname(fromFile), target));
  if (!rel.startsWith(".")) rel = "./" + rel;
  return rel;
}
