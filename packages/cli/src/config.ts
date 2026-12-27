import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  asRecord,
  exists,
  jsonText,
  normalizeRelative,
  parseJsonc,
  readJsonObject,
  readText,
  safePath,
  toPosix,
  writeText,
} from "./fs.js";
import { declaredDependencies, detectPackageManager, PACKAGE_MANAGERS } from "./pm.js";
import { insertViteAliases, viteHelper } from "./vite.js";

export const THEMES = ["minimal", "studio", "terminal"] as const;
export type Theme = (typeof THEMES)[number];

const relativePath = z.string().superRefine((value, ctx) => {
  try {
    normalizeRelative(value);
  } catch (error) {
    ctx.addIssue({
      code: "custom",
      message: error instanceof Error ? error.message : String(error),
    });
  }
});

const alias = z
  .string()
  .regex(
    /^(?:[@~#][a-zA-Z0-9_-]*|[a-zA-Z][a-zA-Z0-9_-]*)(?:\/[a-zA-Z0-9_.-]+)*$/,
    "Invalid import alias",
  )
  .refine((value) => !value.split("/").includes(".."), "Invalid import alias");

export const configSchema = z
  .object({
    $schema: z.string().optional(),
    version: z.literal(1),
    framework: z.enum(["next", "vite", "react"]),
    typescript: z.boolean(),
    tailwind: z.object({
      version: z.union([z.literal(3), z.literal(4), z.literal(0)]),
      css: relativePath,
      config: relativePath.optional(),
    }),
    packageManager: z.enum(PACKAGE_MANAGERS),
    theme: z.enum(THEMES),
    registry: z.string().min(1).optional(),
    paths: z.object({
      components: relativePath,
      lib: relativePath,
      utils: relativePath,
    }),
    aliases: z.object({
      components: alias,
      lib: alias,
      utils: alias,
    }),
    installed: z.array(z.string()).default([]),
  })
  .strict();

export type AvrelConfig = z.infer<typeof configSchema>;

export function readConfig(cwd: string): AvrelConfig | undefined {
  const text = readText(cwd, "avrel.json");
  if (text === undefined) return undefined;
  const parsed = configSchema.safeParse(parseJsonc(text, "avrel.json"));
  if (!parsed.success) throw new Error(`Invalid avrel.json: ${parsed.error.message}`);
  return parsed.data;
}

export function requireConfig(cwd: string): AvrelConfig {
  const config = readConfig(cwd);
  if (!config) throw new Error("avrel.json not found. Run avrel init first.");
  return config;
}

export function writeConfig(cwd: string, config: AvrelConfig): void {
  writeText(cwd, "avrel.json", jsonText(configSchema.parse(config)));
}

function isDir(cwd: string, dir: string): boolean {
  const p = path.join(cwd, dir);
  return existsSync(p) && statSync(p).isDirectory();
}

export function detectFramework(cwd: string): AvrelConfig["framework"] {
  const deps = declaredDependencies(cwd);
  if (
    deps.next ||
    ["js", "mjs", "cjs", "ts", "mts"].some((ext) => exists(cwd, `next.config.${ext}`))
  )
    return "next";
  if (deps.vite || viteConfigFile(cwd)) return "vite";
  return "react";
}

export function viteConfigFile(cwd: string): string | undefined {
  return ["vite.config.ts", "vite.config.mts", "vite.config.js", "vite.config.mjs"].find((f) =>
    exists(cwd, f),
  );
}

export function detectTailwind(cwd: string): 0 | 3 | 4 {
  const deps = declaredDependencies(cwd);
  const range = deps.tailwindcss;
  const installed = path.join(cwd, "node_modules/tailwindcss/package.json");
  if (existsSync(installed)) {
    const pkg = asRecord(JSON.parse(readFileSync(installed, "utf8")) as unknown, installed);
    if (typeof pkg.version === "string") {
      const major = Number.parseInt(pkg.version, 10);
      if (major === 3 || major === 4) return major;
    }
  }
  if (range) {
    const match = /(\d+)/.exec(range);
    if (match?.[1] === "3") return 3;
    if (match?.[1] === "4") return 4;
  }
  if (deps["@tailwindcss/postcss"] || deps["@tailwindcss/vite"]) return 4;
  for (const css of cssCandidates()) {
    const text = exists(cwd, css) ? readFileSync(path.join(cwd, css), "utf8") : "";
    if (/@import\s+["']tailwindcss["']/.test(text)) return 4;
    if (/@tailwind\s+base/.test(text)) return 3;
  }
  if (tailwindConfigFile(cwd)) return 3;
  if (range) return 4;
  return 0;
}

function cssCandidates(): string[] {
  return [
    "app/globals.css",
    "src/app/globals.css",
    "src/index.css",
    "src/styles/globals.css",
    "styles/globals.css",
    "src/global.css",
    "src/globals.css",
    "app/global.css",
    "src/App.css",
    "src/style.css",
  ];
}

export function tailwindConfigFile(cwd: string): string | undefined {
  return [
    "tailwind.config.ts",
    "tailwind.config.js",
    "tailwind.config.cjs",
    "tailwind.config.mjs",
  ].find((f) => exists(cwd, f));
}

export function detectCss(cwd: string, framework: AvrelConfig["framework"]): string {
  const found = cssCandidates().find((f) => exists(cwd, f));
  if (found) return found;
  const src = isDir(cwd, "src");
  if (framework === "next") return src ? "src/app/globals.css" : "app/globals.css";
  if (framework === "vite" || src) return "src/index.css";
  return "app/globals.css";
}

interface AliasMapping {
  prefix: string;
  directory: string;
}

function tsconfigCandidates(cwd: string): string[] {
  return ["tsconfig.json", "tsconfig.app.json", "jsconfig.json"].filter((f) => exists(cwd, f));
}

function readMappings(cwd: string): AliasMapping[] {
  const mappings: AliasMapping[] = [];
  for (const file of tsconfigCandidates(cwd)) {
    const config = readJsonObject(cwd, file);
    const options = config.compilerOptions;
    if (!options || typeof options !== "object") continue;
    const compiler = options as Record<string, unknown>;
    const paths = compiler.paths;
    if (!paths || typeof paths !== "object") continue;
    const baseUrl =
      typeof compiler.baseUrl === "string"
        ? path.resolve(cwd, path.dirname(file), compiler.baseUrl)
        : path.resolve(cwd, path.dirname(file));
    for (const [key, value] of Object.entries(paths as Record<string, unknown>)) {
      if (!key.endsWith("/*") || !Array.isArray(value) || typeof value[0] !== "string") continue;
      const target = value[0];
      if (!target.endsWith("/*") && target !== "*") continue;
      const directory = toPosix(
        path.relative(cwd, path.resolve(baseUrl, target.replace(/\/?\*$/, ""))),
      );
      if (directory.startsWith("..") || path.isAbsolute(directory)) continue;
      mappings.push({ prefix: key.slice(0, -2), directory });
    }
  }
  return mappings;
}

function join(base: string, child: string): string {
  return base ? path.posix.join(base, child) : child;
}

export function detectConfig(cwd: string): AvrelConfig {
  const framework = detectFramework(cwd);
  const src = isDir(cwd, "src");
  const base = src ? "src" : "";
  const mappings = readMappings(cwd);
  const mapping = mappings.find((m) => m.prefix === "@") ?? mappings.find((m) => m.prefix === "~");
  const aliasBase = mapping?.prefix ?? "@";
  const root = mapping ? mapping.directory : base;

  let components = join(root, "components/avrel");
  let lib = join(root, "lib");
  let utils = join(root, "lib/utils.ts");
  let componentsAlias = `${aliasBase}/components/avrel`;
  let libAlias = `${aliasBase}/lib`;
  let utilsAlias = `${aliasBase}/lib/utils`;

  // Reuse an existing shadcn configuration when present.
  if (exists(cwd, "components.json")) {
    const shadcn = readJsonObject(cwd, "components.json");
    const aliases =
      shadcn.aliases && typeof shadcn.aliases === "object"
        ? (shadcn.aliases as Record<string, unknown>)
        : {};
    const resolveAlias = (value: unknown): string | undefined => {
      if (typeof value !== "string") return undefined;
      for (const m of mappings) {
        if (value === m.prefix) return m.directory;
        if (value.startsWith(m.prefix + "/"))
          return join(m.directory, value.slice(m.prefix.length + 1));
      }
      return undefined;
    };
    const c = resolveAlias(aliases.components);
    const l = resolveAlias(aliases.lib);
    const u = resolveAlias(aliases.utils);
    if (c && typeof aliases.components === "string") {
      components = join(c, "avrel");
      componentsAlias = `${aliases.components}/avrel`;
    }
    if (l && typeof aliases.lib === "string") {
      lib = l;
      libAlias = aliases.lib;
    }
    if (u && typeof aliases.utils === "string") {
      utils = `${u}.ts`;
      utilsAlias = aliases.utils;
    }
  }

  const twConfig = tailwindConfigFile(cwd);
  return {
    version: 1,
    framework,
    typescript: exists(cwd, "tsconfig.json") || exists(cwd, "tsconfig.app.json"),
    tailwind: {
      version: detectTailwind(cwd),
      css: detectCss(cwd, framework),
      ...(twConfig ? { config: twConfig } : {}),
    },
    packageManager: detectPackageManager(cwd),
    theme: "minimal",
    paths: { components, lib, utils },
    aliases: { components: componentsAlias, lib: libAlias, utils: utilsAlias },
    installed: [],
  };
}

/** Derive an import alias for a user-selected filesystem path. */
export function aliasForPath(cwd: string, fileOrDir: string, config: AvrelConfig): string {
  const normalized = normalizeRelative(fileOrDir).replace(/\.(ts|tsx)$/, "");
  const mappings = readMappings(cwd);
  for (const m of mappings) {
    if (m.directory === "") return `${m.prefix}/${normalized}`;
    if (normalized.startsWith(m.directory + "/"))
      return `${m.prefix}/${normalized.slice(m.directory.length + 1)}`;
  }
  const current = config.aliases.components;
  const prefix = current.split("/")[0] ?? "@";
  if (normalized.startsWith("src/")) return `${prefix}/${normalized.slice(4)}`;
  return `${prefix}/${normalized}`;
}

export interface PlannedWrite {
  path: string;
  content: string;
}

/** Ensure TypeScript and Vite resolve every alias used by the generated components. */
export function planAliasSetup(
  cwd: string,
  config: AvrelConfig,
): { writes: PlannedWrite[]; warnings: string[] } {
  const writes: PlannedWrite[] = [];
  const warnings: string[] = [];
  const entries: Array<{ alias: string; target: string; exact: boolean }> = [
    { alias: config.aliases.components, target: config.paths.components, exact: false },
    { alias: config.aliases.lib, target: config.paths.lib, exact: false },
    {
      alias: config.aliases.utils,
      target: config.paths.utils.replace(/\.(ts|tsx)$/, ""),
      exact: true,
    },
  ];

  const tsFiles = tsconfigCandidates(cwd);
  const primary = tsFiles.includes("tsconfig.app.json") ? "tsconfig.app.json" : tsFiles[0];
  if (primary) {
    // Configure the primary project and, for Vite, the root project if it has its own paths.
    const targets = [primary];
    for (const file of targets) {
      const text = readText(cwd, file);
      if (text === undefined) continue;
      const data = asRecord(parseJsonc(text, file), file);
      const compiler =
        data.compilerOptions && typeof data.compilerOptions === "object"
          ? (data.compilerOptions as Record<string, unknown>)
          : {};
      const paths =
        compiler.paths && typeof compiler.paths === "object"
          ? { ...(compiler.paths as Record<string, unknown>) }
          : {};
      const dir = path.dirname(path.resolve(cwd, file));
      const base = typeof compiler.baseUrl === "string" ? path.resolve(dir, compiler.baseUrl) : dir;
      let changed = false;

      const resolvedByExisting = (entry: (typeof entries)[number]): boolean => {
        for (const [key, value] of Object.entries(paths)) {
          if (!Array.isArray(value) || typeof value[0] !== "string") continue;
          let resolved: string | undefined;
          if (key === entry.alias) resolved = value[0];
          else if (!entry.exact && key === entry.alias + "/*" && value[0].endsWith("/*")) {
            resolved = value[0].slice(0, -2);
          } else if (
            key.endsWith("/*") &&
            entry.alias.startsWith(key.slice(0, -1)) &&
            value[0].endsWith("/*")
          ) {
            resolved = value[0].slice(0, -1) + entry.alias.slice(key.length - 1);
          }
          if (resolved !== undefined) {
            const actual = path.resolve(base, resolved).replace(/\.(ts|tsx)$/, "");
            return actual === path.resolve(cwd, entry.target);
          }
        }
        return false;
      };

      for (const entry of entries) {
        if (resolvedByExisting(entry)) continue;
        let target = toPosix(path.relative(base, safePath(cwd, entry.target)));
        if (!target.startsWith(".")) target = "./" + target;
        const key = entry.exact ? entry.alias : `${entry.alias}/*`;
        paths[key] = [entry.exact ? target : `${target}/*`];
        changed = true;
      }
      if (changed) {
        compiler.paths = paths;
        data.compilerOptions = compiler;
        writes.push({ path: file, content: jsonText(data) });
      }
    }
  } else {
    warnings.push(
      "No tsconfig.json found; configure your bundler to resolve the aliases in avrel.json.",
    );
  }

  if (config.framework === "vite") {
    const vite = viteConfigFile(cwd);
    if (!vite) {
      warnings.push(
        "No Vite config found. Add resolve.alias entries for the aliases in avrel.json.",
      );
    } else {
      const text = readText(cwd, vite) ?? "";
      const helper = "avrel.vite.js";
      const helperContent = viteHelper([
        { find: config.aliases.utils, replacement: config.paths.utils, exact: true },
        { find: config.aliases.components, replacement: config.paths.components, exact: false },
        { find: config.aliases.lib, replacement: config.paths.lib, exact: false },
      ]);
      if (readText(cwd, helper) !== helperContent)
        writes.push({ path: helper, content: helperContent });
      if (!text.includes("./avrel.vite.js")) {
        const updated = insertViteAliases(text);
        if (updated === undefined) {
          warnings.push(
            "Could not automatically update " +
              vite +
              '. Import { avrelAliases } from "./avrel.vite.js" and add it to resolve.alias.',
          );
        } else {
          writes.push({ path: vite, content: updated });
        }
      }
    }
  }
  return { writes, warnings };
}
