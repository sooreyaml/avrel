import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import * as connected from "../src/connected.js";
import * as controlled from "../src/controlled.js";
import * as root from "../src/index.js";

const ui = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repo = path.resolve(ui, "../..");
const read = (file: string) => readFileSync(file, "utf8");
const json = <T>(file: string): T => JSON.parse(read(file)) as T;

const components: [string, string][] = [
  ["theme-provider", "ThemeProvider"],
  ["streaming-message", "StreamingMessage"],
  ["message-thread", "MessageThread"],
  ["composer", "Composer"],
  ["thread-sidebar", "ThreadSidebar"],
  ["reasoning-block", "ReasoningBlock"],
  ["tool-call-card", "ToolCallCard"],
  ["plan-tracker", "PlanTracker"],
  ["subagent-activity", "SubagentActivity"],
  ["approval-card", "ApprovalCard"],
  ["question-card", "QuestionCard"],
  ["draft-review-card", "DraftReviewCard"],
  ["inline-form-card", "InlineFormCard"],
  ["artifact-pane", "ArtifactPane"],
  ["citation-drawer", "CitationDrawer"],
  ["connector-status-bar", "ConnectorStatusBar"],
];

interface Pkg {
  exports: Record<string, unknown>;
  dependencies: Record<string, string>;
}
interface Manifest {
  name: string;
  dependencies: string[];
  registryDependencies: string[];
  cssVars: string[];
}
interface SizeEntry {
  name: string;
  limit: string;
}

const pkg = json<Pkg>(path.join(ui, "package.json"));

function runtimeImports(file: string, seen = new Set<string>()): Set<string> {
  const found = new Set<string>();
  if (seen.has(file)) return found;
  seen.add(file);
  const re =
    /(?:import|export)\s+(type\s+)?(?:[^'";]*?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
  for (const match of read(file).matchAll(re)) {
    const spec = match[2] ?? match[3];
    if (!spec || match[1]) continue;
    if (spec.startsWith(".")) {
      const target = path.resolve(path.dirname(file), spec);
      const resolved = [
        target.replace(/\.js$/, ".ts"),
        target.replace(/\.js$/, ".tsx"),
        target,
      ].find((candidate) => existsSync(candidate));
      if (!resolved) throw new Error("Cannot resolve " + spec + " from " + file);
      for (const item of runtimeImports(resolved, seen)) found.add(item);
    } else {
      found.add(spec);
    }
  }
  return found;
}

describe("@avrel/ui packaging", () => {
  it("contains exactly the 16 components", () => {
    expect(readdirSync(path.join(ui, "src/components")).sort()).toEqual(
      components.map(([name]) => name).sort(),
    );
  });

  it.each(components)("exports %s and declares its package metadata", (name, component) => {
    const rootExports = root as Record<string, unknown>;
    expect(rootExports[component]).toBe((controlled as Record<string, unknown>)[component]);
    expect(rootExports[component]).toBeDefined();
    expect(pkg.exports["./" + name]).toBeDefined();
    expect(pkg.exports["./" + name + "/manifest.json"]).toBeDefined();
    if (name !== "theme-provider") {
      const connectedName = "Connected" + component;
      expect(rootExports[connectedName]).toBe(
        (connected as Record<string, unknown>)[connectedName],
      );
      expect(rootExports[connectedName]).toBeDefined();
      expect(pkg.exports["./" + name + "/connected"]).toBeDefined();
    }

    const dir = path.join(ui, "src/components", name);
    const manifest = json<Manifest>(path.join(dir, "manifest.json"));
    expect(manifest.name).toBe(name);
    for (const dependency of manifest.dependencies) {
      expect(Object.keys(pkg.dependencies)).toContain(dependency);
    }
    for (const dependency of manifest.registryDependencies) {
      expect(components.map(([item]) => item)).toContain(dependency);
      expect(dependency).not.toBe(name);
    }
    const tokens = new Set<string>();
    for (const folder of ["tokens", "themes"]) {
      for (const file of readdirSync(path.join(ui, "src", folder))) {
        if (!file.endsWith(".css")) continue;
        for (const match of read(path.join(ui, "src", folder, file)).matchAll(
          /(--avrel-[a-z0-9-]+)\s*:/g,
        )) {
          tokens.add(match[1]!);
        }
      }
    }
    // Components may define local variables in their own CSS or inline styles.
    const localFiles = [
      path.join(ui, "src/primitives/primitives.css"),
      ...readdirSync(dir)
        .filter((file) => /\.(css|ts|tsx)$/.test(file) && !file.includes(".test."))
        .map((file) => path.join(dir, file)),
    ];
    for (const file of localFiles) {
      for (const match of read(file).matchAll(/(--avrel-[a-z0-9-]+)["']?\s*:/g)) {
        tokens.add(match[1]!);
      }
    }
    for (const variable of manifest.cssVars) expect(tokens.has(variable), variable).toBe(true);
    const css = readdirSync(dir).find((file) => file.endsWith(".css"));
    if (css) {
      for (const match of read(path.join(dir, css)).matchAll(/var\((--avrel-[a-z0-9-]+)/g)) {
        expect(manifest.cssVars).toContain(match[1]);
      }
    }

    const rootSizes = json<SizeEntry[]>(path.join(repo, ".size-limit.json"));
    const uiSizes = json<SizeEntry[]>(path.join(ui, ".size-limit.json"));
    for (const entry of name === "theme-provider" ? [name] : [name, name + "/connected"]) {
      expect(rootSizes.find((item) => item.name === "@avrel/ui/" + entry)?.limit).toBe("12 KB");
      expect(uiSizes.find((item) => item.name === "@avrel/ui/" + entry)?.limit).toBe("12 KB");
    }
  });

  it("keeps the controlled aggregate independent of adapters", () => {
    const imports = runtimeImports(path.join(ui, "src/controlled.ts"));
    expect([...imports].filter((item) => item.startsWith("@avrel/adapters"))).toEqual([]);
    expect(pkg.exports["./controlled"]).toBeDefined();
    expect(pkg.exports["./connected"]).toBeDefined();
  });

  it("uses only central z-index tokens and avoids clipping horizontal overflow", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const item of readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, item.name);
        if (item.isDirectory()) walk(file);
        else if (file.endsWith(".css")) files.push(file);
      }
    };
    walk(path.join(ui, "src"));
    for (const file of files) {
      const css = read(file).replace(/\/\*[\s\S]*?\*\//g, "");
      for (const match of css.matchAll(/z-index\s*:\s*([^;]+);/g)) {
        expect(match[1]!.trim(), file).toMatch(/^var\(--avrel-z-[a-z-]+\)$/);
      }
      expect(css, file).not.toMatch(/overflow-x\s*:\s*clip/);
    }
  });
});
