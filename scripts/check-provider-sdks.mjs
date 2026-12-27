#!/usr/bin/env node
// NFR-06 dependency guard: fail if any package under packages/ declares or resolves
// a model-provider SDK (directly or transitively), or imports one from source.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packagesDir = path.join(root, "packages");

/** Exact package names and scope prefixes that count as provider SDKs. */
const FORBIDDEN_EXACT = new Set([
  "openai",
  "anthropic",
  "langgraph",
  "langchain",
  "strands-agents",
  "ai",
  "boto3",
]);
const FORBIDDEN_PREFIXES = [
  "@anthropic-ai/",
  "@langchain/",
  "@aws-sdk/",
  "@ai-sdk/",
  "@strands-agents/",
  "langgraph-",
  "@langchain",
];

export function isForbidden(name) {
  return FORBIDDEN_EXACT.has(name) || FORBIDDEN_PREFIXES.some((p) => name.startsWith(p));
}

const DEP_FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];

function walkDeps(node, trail, found) {
  if (!node || typeof node !== "object") return;
  for (const field of DEP_FIELDS) {
    const deps = node[field];
    if (!deps) continue;
    for (const [name, child] of Object.entries(deps)) {
      const next = [...trail, name];
      if (isForbidden(name)) found.push(next.join(" > "));
      if (child && typeof child === "object") walkDeps(child, next, found);
    }
  }
}

const SOURCE_EXT = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".mjs", ".cjs", ".py"]);
const IMPORT_RE =
  /(?:from\s+|import\s*\(\s*|require\s*\(\s*|import\s+)["']([^"']+)["']|^\s*(?:from|import)\s+([A-Za-z_][\w.]*)/gm;

function* sourceFiles(dir) {
  for (const entry of readdirSync(dir)) {
    if (["node_modules", "dist", ".venv", "__pycache__"].includes(entry)) continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) yield* sourceFiles(full);
    else if (SOURCE_EXT.has(path.extname(entry))) yield full;
  }
}

function packageNameOf(spec) {
  if (spec.startsWith("@")) return spec.split("/").slice(0, 2).join("/");
  return spec.split("/")[0].split(".")[0];
}

export function run() {
  const violations = [];
  const pkgs = readdirSync(packagesDir).filter((d) =>
    statSync(path.join(packagesDir, d)).isDirectory(),
  );

  for (const pkg of pkgs) {
    const dir = path.join(packagesDir, pkg);
    const manifestPath = path.join(dir, "package.json");
    let manifest;
    try {
      manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    } catch {
      manifest = undefined; // Python package (protocol-py)
    }

    if (manifest) {
      for (const field of DEP_FIELDS) {
        for (const name of Object.keys(manifest[field] ?? {})) {
          if (isForbidden(name)) violations.push(`packages/${pkg}/package.json ${field}: ${name}`);
        }
      }
      const tree = JSON.parse(
        execFileSync(
          "pnpm",
          ["--filter", manifest.name, "list", "--json", "--depth", "Infinity", "--prod"],
          {
            cwd: root,
            encoding: "utf8",
          },
        ),
      );
      const found = [];
      for (const node of tree) walkDeps(node, [manifest.name], found);
      for (const f of found) violations.push(`packages/${pkg} dependency tree: ${f}`);
    } else {
      const pyproject = path.join(dir, "pyproject.toml");
      try {
        const text = readFileSync(pyproject, "utf8");
        for (const m of text.matchAll(/^\s*"?([A-Za-z0-9_.-]+)"?\s*(?:[<>=~!]|")/gm)) {
          const name = m[1].toLowerCase().replaceAll("_", "-");
          if (isForbidden(name)) violations.push(`packages/${pkg}/pyproject.toml: ${m[1]}`);
        }
      } catch {
        /* no pyproject */
      }
    }

    for (const file of sourceFiles(dir)) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(IMPORT_RE)) {
        const spec = m[1] ?? m[2];
        if (!spec || spec.startsWith(".")) continue;
        if (isForbidden(packageNameOf(spec)))
          violations.push(`${path.relative(root, file)} imports ${spec}`);
      }
    }
  }
  return { packages: pkgs, violations };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { packages, violations } = run();
  if (violations.length > 0) {
    console.error("NFR-06 violation: provider SDKs found in packages/*:");
    for (const v of violations) console.error(`  - ${v}`);
    process.exit(1);
  }
  console.log(
    `NFR-06 OK: no provider SDKs in ${packages.length} packages (${packages.join(", ")})`,
  );
}
