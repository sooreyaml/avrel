import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";
import { compare, cssToRegistry, mergeCss, themeForRoot, themeVariables } from "./css.js";
import {
  itemNameSchema,
  manifestSchema,
  validateItem,
  validateRegistry,
  type ComponentManifest,
  type Registry,
  type RegistryFile,
  type RegistryItem,
} from "./schema.js";
import { getModuleReferences, packageName, rewriteModules } from "./transform.js";

export const LAYERS: Readonly<Record<string, string>> = {
  "streaming-message": "Chat & Streaming",
  "message-thread": "Chat & Streaming",
  composer: "Chat & Streaming",
  "thread-sidebar": "Chat & Streaming",
  "reasoning-block": "Execution",
  "tool-call-card": "Execution",
  "plan-tracker": "Execution",
  "subagent-activity": "Execution",
  "approval-card": "Human-in-the-Loop",
  "question-card": "Human-in-the-Loop",
  "draft-review-card": "Human-in-the-Loop",
  "inline-form-card": "Human-in-the-Loop",
  "artifact-pane": "Surfaces & Theme",
  "citation-drawer": "Surfaces & Theme",
  "connector-status-bar": "Surfaces & Theme",
  "theme-provider": "Surfaces & Theme",
};

export interface BuildOptions {
  root: string;
  /** When set, emit modular items whose registry dependencies are absolute URLs. */
  registryUrl?: string;
}

interface PackageJson {
  name: string;
  version: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

const sorted = (values: Iterable<string>): string[] => [...new Set(values)].sort(compare);
const posix = (p: string): string => p.split(path.sep).join("/");
const isCode = (p: string): boolean => /\.(ts|tsx)$/.test(p) && !p.endsWith(".d.ts");
const isTest = (p: string): boolean => /\.(test|spec)\.[^.]+$/.test(p) || p.includes("/__tests__/");

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

function walk(dir: string, base = dir): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    compare(a.name, b.name),
  )) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, base));
    else if (entry.isFile()) {
      const rel = posix(path.relative(base, full));
      if (!isTest(rel)) out.push(rel);
    }
  }
  return out;
}

function title(name: string): string {
  return name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

interface Owner {
  name: string;
  kind: "component" | "connected" | "shared" | "theme";
  component?: string;
  theme?: string;
}

function ownerOf(file: string, components: ReadonlySet<string>): Owner {
  const parts = file.split("/");
  if (parts[0] === "components" && parts[1] && components.has(parts[1])) {
    const component = parts[1];
    if (parts.length === 3 && parts[2] === "connected.tsx") {
      return { name: `${component}-connected`, kind: "connected", component };
    }
    return { name: component, kind: "component", component };
  }
  if (file === "lib/cn.ts") return { name: "avrel-utils", kind: "shared" };
  if (file === "tokens/base.css") return { name: "avrel-tokens", kind: "shared" };
  if (file === "themes/code.css") return { name: "avrel-tokens", kind: "shared" };
  if (file === "primitives/primitives.css") return { name: "avrel-styles", kind: "shared" };
  if (file === "tailwind-preset.ts") return { name: "avrel-tailwind-preset", kind: "shared" };
  if (parts[0] === "themes" && file.endsWith(".css")) {
    const theme = path.posix.basename(file, ".css");
    return { name: `theme-${theme}`, kind: "theme", theme };
  }
  if (parts[0] === "lib" || parts[0] === "primitives") {
    const stem = file
      .slice(parts[0].length + 1)
      .replace(/\.(ts|tsx|css)$/, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
      .toLowerCase();
    return {
      name: `avrel-${parts[0] === "lib" ? "lib" : "primitive"}-${stem}`,
      kind: "shared",
    };
  }
  throw new Error(`Cannot assign UI source file to a registry item: ${file}`);
}

function targetOf(file: string): { target: string; type: RegistryFile["type"] } {
  if (file === "lib/cn.ts") return { target: "@lib/utils.ts", type: "registry:lib" };
  if (file.startsWith("lib/"))
    return { target: `@lib/avrel/${file.slice(4)}`, type: "registry:lib" };
  if (file.startsWith("components/"))
    return {
      target: `@components/avrel/${file.slice("components/".length)}`,
      type: "registry:component",
    };
  if (file.startsWith("primitives/"))
    return {
      target: `@components/avrel/_primitives/${file.slice("primitives/".length)}`,
      type: "registry:component",
    };
  if (file.startsWith("tokens/") || file.startsWith("themes/"))
    return { target: `@components/avrel/_styles/${file}`, type: "registry:component" };
  if (file === "tailwind-preset.ts")
    return { target: "@lib/avrel/tailwind-preset.ts", type: "registry:lib" };
  throw new Error(`Cannot map UI source file to a consumer path: ${file}`);
}

function consumerImport(file: string): string {
  if (file === "lib/cn.ts") return "@/lib/utils";
  const { target } = targetOf(file);
  const alias = target.replace(/^@components\//, "@/components/").replace(/^@lib\//, "@/lib/");
  return alias.replace(/\.(ts|tsx)$/, "").replace(/\/index$/, "");
}

export function serialize(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}

/** Generate a deterministic map of registry filenames to serialized JSON. */
export function generateRegistry(options: BuildOptions): Map<string, string> {
  const root = path.resolve(options.root);
  const uiRoot = path.join(root, "packages/ui");
  const src = path.join(uiRoot, "src");
  const componentsDir = path.join(src, "components");
  if (!existsSync(componentsDir))
    throw new Error(`UI components directory not found: ${componentsDir}`);

  const ui = readJson<PackageJson>(path.join(uiRoot, "package.json"));
  const manifests = new Map<string, ComponentManifest>();
  for (const entry of readdirSync(componentsDir, { withFileTypes: true }).sort((a, b) =>
    compare(a.name, b.name),
  )) {
    if (!entry.isDirectory()) continue;
    const manifestFile = path.join(componentsDir, entry.name, "manifest.json");
    if (!existsSync(manifestFile)) throw new Error(`Missing manifest for component ${entry.name}`);
    const manifest = manifestSchema.parse(readJson<unknown>(manifestFile));
    if (manifest.name !== entry.name)
      throw new Error(`Manifest name ${manifest.name} does not match directory ${entry.name}`);
    manifests.set(entry.name, manifest);
  }
  if (manifests.size === 0) throw new Error("No UI components found");
  const componentNames = new Set(manifests.keys());

  const files = walk(src).filter(
    (f) =>
      (isCode(f) || f.endsWith(".css")) &&
      !["index.ts", "connected.ts", "controlled.ts"].includes(f),
  );
  const fileSet = new Set(files);
  const owners = new Map<string, Owner>();
  const items = new Map<string, RegistryItem>();
  const deps = new Map<string, Set<string>>();
  const npm = new Map<string, Set<string>>();
  const devNpm = new Map<string, Set<string>>();

  const ensure = (owner: Owner): RegistryItem => {
    const existing = items.get(owner.name);
    if (existing) return existing;
    itemNameSchema.parse(owner.name);
    const layer = owner.component ? (LAYERS[owner.component] ?? "Other") : undefined;
    const item: RegistryItem = {
      $schema: "https://ui.shadcn.com/schema/registry-item.json",
      name: owner.name,
      type:
        owner.kind === "theme"
          ? "registry:theme"
          : owner.kind === "shared"
            ? "registry:lib"
            : (manifests.get(owner.component ?? "")?.type ?? "registry:ui"),
      title: title(owner.name),
      description:
        owner.kind === "theme"
          ? `Avrel ${title(owner.theme ?? "")} theme tokens`
          : owner.kind === "connected"
            ? `Connected ${title(owner.component ?? "")} bound to @avrel/adapters`
            : owner.kind === "component"
              ? `Avrel ${title(owner.name)} component`
              : `Shared Avrel ${title(owner.name.replace(/^avrel-/, ""))}`,
      dependencies: [],
      devDependencies: [],
      registryDependencies: [],
      files: [],
      categories: [layer ?? (owner.kind === "theme" ? "Themes" : "Shared")],
      meta: {
        avrel: {
          kind: owner.kind,
          ...(layer ? { layer } : {}),
          ...(owner.component ? { component: owner.component } : {}),
          ...(owner.theme ? { theme: owner.theme } : {}),
          registryDependencies: [],
          owners: {},
        },
      },
    };
    items.set(owner.name, item);
    deps.set(owner.name, new Set());
    npm.set(owner.name, new Set());
    devNpm.set(owner.name, new Set());
    return item;
  };

  for (const file of files) {
    const owner = ownerOf(file, componentNames);
    const existing = items.get(owner.name);
    if (
      existing &&
      (existing.meta.avrel.kind !== owner.kind || existing.meta.avrel.component !== owner.component)
    ) {
      throw new Error(`Registry item name collision: ${owner.name}`);
    }
    owners.set(file, owner);
    ensure(owner);
  }

  const addDep = (from: string, to: string): void => {
    if (!items.has(to)) throw new Error(`Unknown registry dependency ${to} required by ${from}`);
    if (from !== to) deps.get(from)?.add(to);
  };

  const resolveFile = (candidate: string): string | undefined => {
    const normalized = path.posix.normalize(candidate);
    if (normalized.startsWith("../") || path.posix.isAbsolute(normalized)) return undefined;
    const candidates = [
      normalized,
      normalized.replace(/\.js$/, ".ts"),
      normalized.replace(/\.js$/, ".tsx"),
      normalized.replace(/\.jsx$/, ".tsx"),
      `${normalized}.ts`,
      `${normalized}.tsx`,
      `${normalized}/index.ts`,
      `${normalized}/index.tsx`,
    ];
    return candidates.find((c) => fileSet.has(c));
  };

  const resolveInternal = (from: string, specifier: string): string | undefined => {
    let candidate: string | undefined;
    if (
      specifier === "." ||
      specifier === ".." ||
      specifier.startsWith("./") ||
      specifier.startsWith("../")
    ) {
      candidate = path.posix.join(path.posix.dirname(from), specifier);
    } else if (specifier === "@avrel/ui" || specifier.startsWith("@avrel/ui/")) {
      const sub = specifier.slice("@avrel/ui".length + 1);
      if (!sub || sub === "connected" || sub === "controlled")
        throw new Error(
          `Unsupported aggregate UI import ${specifier} in ${from}; use a component subpath`,
        );
      if (sub === "styles.css")
        throw new Error(`Unsupported aggregate stylesheet import ${specifier} in ${from}`);
      const first = sub.split("/")[0] ?? "";
      candidate = componentNames.has(first) ? `components/${sub}` : sub;
    } else if (
      specifier.startsWith("@avrel/") &&
      !["@avrel/protocol", "@avrel/adapters"].includes(packageName(specifier))
    ) {
      throw new Error(`Unresolved Avrel workspace import ${specifier} in ${from}`);
    }
    if (candidate === undefined) return undefined;
    const resolved = resolveFile(candidate);
    if (!resolved) throw new Error(`Unresolved internal import ${specifier} in ${from}`);
    return resolved;
  };

  const versions: Record<string, string> = {
    ...ui.devDependencies,
    ...ui.peerDependencies,
    ...ui.dependencies,
  };

  const internalVersions = new Map<string, string>();
  for (const [name, dir] of [
    ["@avrel/protocol", "protocol"],
    ["@avrel/adapters", "adapters"],
  ] as const) {
    const pkg = readJson<PackageJson>(path.join(root, "packages", dir, "package.json"));
    internalVersions.set(name, pkg.version);
  }

  const dependencySpec = (name: string): string => {
    const internal = internalVersions.get(name);
    if (internal) return name + "@^" + internal;
    const version = versions[name];
    if (!version || version.startsWith("workspace:")) return name;
    return `${name}@${version}`;
  };

  const addExternal = (owner: string, specifier: string, from: string): void => {
    if (specifier.startsWith("node:") || builtinModules.includes(specifier))
      throw new Error(`Node built-in import ${specifier} in browser component ${from}`);
    const name = packageName(specifier);
    if (name === "react" || name === "react-dom") return;
    if (name === "hast") {
      devNpm.get(owner)?.add(dependencySpec("@types/hast"));
      return;
    }
    if (!(name in (ui.dependencies ?? {})) && !(name in (ui.peerDependencies ?? {}))) {
      throw new Error(`Undeclared external dependency ${specifier} imported by ${from}`);
    }
    npm.get(owner)?.add(dependencySpec(name));
  };

  for (const file of files) {
    const owner = owners.get(file);
    if (!owner) throw new Error(`Missing owner for ${file}`);
    const source = readFileSync(path.join(src, file), "utf8").replace(/\r\n/g, "\n");
    let content = source;
    if (isCode(file)) {
      content = rewriteModules(source, file, (specifier) => {
        const resolved = resolveInternal(file, specifier);
        if (resolved !== undefined) {
          const targetOwner = owners.get(resolved);
          if (!targetOwner) throw new Error(`Missing owner for ${resolved}`);
          addDep(owner.name, targetOwner.name);
          return consumerImport(resolved);
        }
        addExternal(owner.name, specifier, file);
        return specifier;
      });
      for (const ref of getModuleReferences(content, file)) {
        if (
          ref.specifier === "@avrel/ui" ||
          ref.specifier.startsWith("@avrel/ui/") ||
          ref.specifier.startsWith(".")
        ) {
          throw new Error(`Unresolved internal import ${ref.specifier} remains in ${file}`);
        }
      }
    } else if (file.endsWith(".css")) {
      if (/@import\s|url\(\s*["']?\.{1,2}\//.test(source)) {
        throw new Error(`Unsupported relative or imported CSS asset in ${file}`);
      }
      if (owner.kind === "theme" && owner.theme) content = themeForRoot(source, owner.theme);
    }
    const mapped = targetOf(file);
    items.get(owner.name)?.files.push({
      path: `packages/ui/src/${file}`,
      content,
      type: mapped.type,
      target: mapped.target,
    });
  }

  const available = new Set<string>();
  for (const file of files) {
    for (const match of readFileSync(path.join(src, file), "utf8").matchAll(
      /(--avrel-[a-z0-9-]+)["']?\s*:/g,
    )) {
      if (match[1]) available.add(match[1]);
    }
  }

  const hasStyles = items.has("avrel-styles");
  const defaultTheme = "theme-minimal";
  for (const [name, manifest] of manifests) {
    if (!items.has(name)) throw new Error(`Component ${name} has no source files`);
    const connected = `${name}-connected`;
    for (const dep of manifest.registryDependencies) addDep(name, dep);
    if (hasStyles) addDep(name, "avrel-styles");
    if (items.has(defaultTheme)) addDep(name, defaultTheme);
    if (items.has(connected)) {
      addDep(connected, name);
      // Manifest peer dependencies describe the optional connected wrapper.
      for (const peer of manifest.peerDependencies) {
        if (peer !== "react" && peer !== "react-dom" && peer !== "tailwindcss")
          npm.get(connected)?.add(dependencySpec(peer));
      }
    }
    for (const dep of manifest.devDependencies) devNpm.get(name)?.add(dependencySpec(dep));

    for (const cssVar of manifest.cssVars) {
      if (!available.has(cssVar))
        throw new Error(`${name} manifest references undefined CSS variable ${cssVar}`);
    }
  }

  for (const item of items.values()) {
    if (item.meta.avrel.kind === "theme") {
      if (items.has("avrel-tokens")) addDep(item.name, "avrel-tokens");
    }
  }

  // Detect cycles in the modular graph before flattening.
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (name: string, stack: string[]): void => {
    if (visiting.has(name))
      throw new Error(`Cyclic registry dependency: ${[...stack, name].join(" -> ")}`);
    if (visited.has(name)) return;
    visiting.add(name);
    for (const dep of sorted(deps.get(name) ?? [])) visit(dep, [...stack, name]);
    visiting.delete(name);
    visited.add(name);
  };
  for (const name of sorted(items.keys())) visit(name, []);

  const closure = (name: string): string[] => {
    const result: string[] = [];
    const seen = new Set<string>();
    const collect = (current: string): void => {
      if (seen.has(current)) return;
      seen.add(current);
      for (const dep of sorted(deps.get(current) ?? [])) collect(dep);
      result.push(current);
    };
    collect(name);
    return result;
  };

  const baseCss = existsSync(path.join(src, "tokens/base.css"))
    ? readFileSync(path.join(src, "tokens/base.css"), "utf8")
    : "";

  const published: RegistryItem[] = [];
  for (const name of sorted(items.keys())) {
    const item = items.get(name);
    if (!item) continue;
    const direct = sorted(deps.get(name) ?? []);
    const included = options.registryUrl ? [name] : closure(name);
    const outputFiles: RegistryFile[] = [];
    const fileOwners: Record<string, string> = {};
    const allNpm = new Set<string>();
    const allDev = new Set<string>();
    let css = {};
    for (const current of included) {
      const part = items.get(current);
      if (!part) throw new Error(`Missing registry item ${current}`);
      for (const file of [...part.files].sort((a, b) => compare(a.target, b.target))) {
        outputFiles.push(file);
        fileOwners[file.target] = current;
        if (file.path.endsWith(".css")) css = mergeCss(css, cssToRegistry(file.content));
      }
      for (const d of npm.get(current) ?? []) allNpm.add(d);
      for (const d of devNpm.get(current) ?? []) allDev.add(d);
    }
    outputFiles.sort((a, b) => compare(cssOrder(a), cssOrder(b)) || compare(a.target, b.target));

    const result: RegistryItem = {
      ...item,
      dependencies: sorted(allNpm),
      devDependencies: sorted(allDev),
      registryDependencies: options.registryUrl
        ? direct.map((d) => `${(options.registryUrl ?? "").replace(/\/+$/, "")}/${d}.json`)
        : [],
      files: outputFiles,
      ...(Object.keys(css).length > 0 ? { css } : {}),
      docs: "Import the project's global stylesheet from the application entry point to load Avrel styles.",
      meta: {
        avrel: {
          ...item.meta.avrel,
          registryDependencies: direct,
          owners: Object.fromEntries(Object.entries(fileOwners).sort(([a], [b]) => compare(a, b))),
        },
      },
    };
    if (result.css && "@theme inline" in result.css) {
      const mapping = result.css["@theme inline"];
      if (mapping && typeof mapping === "object" && !Array.isArray(mapping)) {
        const themeMapping: Record<string, string> = {};
        for (const [key, value] of Object.entries(mapping)) {
          if (typeof value !== "string")
            throw new Error("Unsupported Tailwind theme mapping: " + key);
          themeMapping[key.replace(/^--/, "")] = value;
        }
        result.cssVars = { theme: themeMapping };
        delete result.css["@theme inline"];
      }
    }

    if (item.meta.avrel.kind === "theme" && item.meta.avrel.theme) {
      const theme = item.meta.avrel.theme;
      result.cssVars = themeVariables(
        baseCss + "\n" + readFileSync(path.join(src, "themes", "code.css"), "utf8"),
        readFileSync(path.join(src, "themes", `${theme}.css`), "utf8"),
        theme,
      );
      // shadcn applies the structured CSS, which preserves scoped and system-dark selectors.
      // Store the equivalent variable map in metadata to avoid injecting duplicate rules.
      result.meta.avrel.cssVars = result.cssVars;
      delete result.cssVars;
    }
    validateItem(result);
    published.push(result);
  }

  const registry: Registry = {
    $schema: "https://ui.shadcn.com/schema/registry.json",
    name: "avrel",
    homepage: "https://github.com/sooreyaml/avrel",
    items: published.map((item) => {
      const { css: _css, ...rest } = item;
      const { owners: _owners, cssVars: _cssVars, ...meta } = item.meta.avrel;
      return {
        ...rest,
        files: item.files.map(({ path: filePath, type, target }) => ({
          path: filePath,
          type,
          target,
        })),
        meta: { avrel: { ...meta, owners: {} } },
      };
    }),
  };
  // The catalog records the modular dependency graph for discovery.
  for (const item of registry.items) {
    item.registryDependencies = [...item.meta.avrel.registryDependencies];
  }
  validateRegistry(registry);

  const output = new Map<string, string>();
  const catalog = serialize(registry);
  output.set("registry.json", catalog);
  output.set("index.json", catalog);
  for (const item of published) {
    if (item.name === "index" || item.name === "registry")
      throw new Error(`Reserved registry item name: ${item.name}`);
    output.set(`${item.name}.json`, serialize(item));
  }
  return output;
}

function cssOrder(file: RegistryFile): string {
  if (!file.path.endsWith(".css")) return "9";
  if (file.path.endsWith("/tokens/base.css")) return "0";
  if (file.path.includes("/themes/")) return "1";
  if (file.path.endsWith("/primitives/primitives.css")) return "2";
  return "3";
}

export function findDrift(outDir: string, expected: ReadonlyMap<string, string>): string[] {
  const drift: string[] = [];
  const actual = existsSync(outDir)
    ? readdirSync(outDir).filter((name) => statSync(path.join(outDir, name)).isFile())
    : [];
  for (const [name, content] of expected) {
    const file = path.join(outDir, name);
    if (!existsSync(file)) drift.push(`missing: ${name}`);
    else if (readFileSync(file, "utf8") !== content) drift.push(`changed: ${name}`);
  }
  for (const name of actual) {
    if (!expected.has(name)) drift.push(`stale: ${name}`);
  }
  return drift.sort(compare);
}

export function writeRegistry(outDir: string, output: ReadonlyMap<string, string>): void {
  mkdirSync(outDir, { recursive: true });
  for (const name of readdirSync(outDir)) {
    if (!output.has(name) && name.endsWith(".json")) rmSync(path.join(outDir, name));
  }
  for (const [name, content] of output) writeFileSync(path.join(outDir, name), content);
}

export function validateRegistryDirectory(outDir: string): { items: number; components: number } {
  if (!existsSync(outDir)) throw new Error(`Registry directory does not exist: ${outDir}`);
  const registry = readJson<Registry>(path.join(outDir, "registry.json"));
  validateRegistry(registry);
  const index = readJson<Registry>(path.join(outDir, "index.json"));
  validateRegistry(index);
  if (serialize(index) !== serialize(registry))
    throw new Error("registry.json and index.json differ");
  let components = 0;
  const names = new Set<string>();
  for (const entry of registry.items) {
    if (names.has(entry.name)) throw new Error(`Duplicate registry item: ${entry.name}`);
    names.add(entry.name);
    const file = path.join(outDir, `${entry.name}.json`);
    if (!existsSync(file)) throw new Error(`Missing registry item: ${entry.name}.json`);
    const item = readJson<RegistryItem>(file);
    validateItem(item);
    if (item.name !== entry.name) throw new Error(`Registry item name mismatch: ${entry.name}`);
    if (item.meta?.avrel?.kind === "component") components += 1;
    for (const f of item.files ?? []) {
      if (typeof f.content !== "string")
        throw new Error(`Missing content in ${item.name}: ${f.path}`);
      if (isCode(f.path)) {
        for (const ref of getModuleReferences(f.content, f.path)) {
          if (ref.specifier === "@avrel/ui" || ref.specifier.startsWith("@avrel/ui/"))
            throw new Error(`Unresolved UI import in ${item.name}: ${ref.specifier}`);
        }
      }
    }
    for (const dep of item.meta?.avrel?.registryDependencies ?? []) {
      if (!registry.items.some((candidate) => candidate.name === dep))
        throw new Error(`${item.name} references missing registry item ${dep}`);
    }
  }
  return { items: registry.items.length, components };
}
