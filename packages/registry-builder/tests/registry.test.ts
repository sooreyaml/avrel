import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  findDrift,
  generateRegistry,
  getModuleReferences,
  rewriteModules,
  validateItem,
  validateRegistryDirectory,
  writeRegistry,
  type Registry,
  type RegistryItem,
} from "../src/index.js";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const temps: string[] = [];

function fixture(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "avrel-registry-"));
  temps.push(dir);
  mkdirSync(path.join(dir, "packages/ui"), { recursive: true });
  for (const dirName of ["protocol", "adapters"]) {
    mkdirSync(path.join(dir, "packages", dirName), { recursive: true });
    cpSync(
      path.join(repo, "packages", dirName, "package.json"),
      path.join(dir, "packages", dirName, "package.json"),
    );
  }
  cpSync(path.join(repo, "packages/ui/package.json"), path.join(dir, "packages/ui/package.json"));
  cpSync(path.join(repo, "packages/ui/src"), path.join(dir, "packages/ui/src"), {
    recursive: true,
  });
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function item(output: Map<string, string>, name: string): RegistryItem {
  const text = output.get(name + ".json");
  if (!text) throw new Error("Missing " + name);
  return JSON.parse(text) as RegistryItem;
}

describe("registry generation", { timeout: 30000 }, () => {
  const output = generateRegistry({ root: repo });

  it("generates all 16 components, connected wrappers, and three themes", () => {
    const registry = JSON.parse(output.get("registry.json") ?? "") as Registry;
    expect(output.get("index.json")).toBe(output.get("registry.json"));
    const components = registry.items.filter((i) => i.meta.avrel.kind === "component");
    expect(components).toHaveLength(16);
    expect(registry.items.filter((i) => i.meta.avrel.kind === "connected")).toHaveLength(15);
    for (const theme of ["minimal", "studio", "terminal"]) {
      expect(item(output, "theme-" + theme).type).toBe("registry:theme");
    }
  });

  it("validates every item against the official shadcn schema", () => {
    for (const [name, content] of output) {
      if (name === "registry.json" || name === "index.json") continue;
      expect(() => validateItem(JSON.parse(content))).not.toThrow();
    }
    expect(() => validateItem({ name: "broken", type: "registry:unknown" })).toThrow(
      /Invalid shadcn/,
    );
    expect(() =>
      validateItem({
        name: "broken",
        type: "registry:ui",
        files: [{ path: "a.css", type: "registry:file" }],
      }),
    ).toThrow(/Invalid shadcn/);
  });

  it("rewrites internal imports and preserves external imports and client directives", () => {
    for (const [name, content] of output) {
      if (name === "registry.json" || name === "index.json") continue;
      const current = JSON.parse(content) as RegistryItem;
      const targets = new Set(current.files.map((f) => f.target));
      for (const file of current.files) {
        expect(file.path).not.toMatch(/\.test\./);
        if (!/\.tsx?$/.test(file.path)) continue;
        for (const ref of getModuleReferences(file.content, file.path)) {
          expect(ref.specifier).not.toMatch(/^@avrel\/ui(?:\/|$)/);
          expect(ref.specifier.startsWith(".")).toBe(false);
          if (ref.specifier.startsWith("@/")) {
            const base =
              ref.specifier === "@/lib/utils"
                ? "@lib/utils"
                : ref.specifier.startsWith("@/components/")
                  ? "@components/" + ref.specifier.slice("@/components/".length)
                  : "@lib/" + ref.specifier.slice("@/lib/".length);
            const resolved = [
              base + ".ts",
              base + ".tsx",
              base + "/index.ts",
              base + "/index.tsx",
              base,
            ].some((candidate) => targets.has(candidate));
            expect(resolved, current.name + ": " + file.path + " -> " + ref.specifier).toBe(true);
          }
        }
      }
    }
    const releasedVersion = (
      JSON.parse(readFileSync(path.join(repo, "packages/protocol/package.json"), "utf8")) as {
        version: string;
      }
    ).version;
    const approval = item(output, "approval-card");
    const source = approval.files.find((f) => f.path.endsWith("/approval-card/index.tsx"));
    expect(source?.content.startsWith('"use client";')).toBe(true);
    expect(source?.content).toContain("@/components/avrel/tool-call-card/json-tree");
    expect(
      item(output, "connector-status-bar").dependencies.some(
        (d) => d === "@avrel/protocol@^" + releasedVersion,
      ),
    ).toBe(true);
    expect(approval.dependencies.some((d) => d.startsWith("@avrel/adapters"))).toBe(false);
    expect(item(output, "approval-card-connected").dependencies).toContain(
      "@avrel/adapters@^" + releasedVersion,
    );
    expect(item(output, "streaming-message").devDependencies).toContainEqual(
      expect.stringMatching(/^@types\/hast@/),
    );
  });

  it("is deterministic and excludes tests", () => {
    expect([...generateRegistry({ root: repo })]).toEqual([...output]);
  });

  it("supports modular output with absolute registry URLs", () => {
    const modular = generateRegistry({ root: repo, registryUrl: "https://example.com/r/" });
    const approval = item(modular, "approval-card");
    expect(approval.registryDependencies).toContain("https://example.com/r/tool-call-card.json");
    expect(
      approval.files.every((f) => f.path.startsWith("packages/ui/src/components/approval-card/")),
    ).toBe(true);
  });

  it("writes, validates, detects drift, and removes stale files", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "avrel-registry-out-"));
    temps.push(dir);
    writeRegistry(dir, output);
    expect(validateRegistryDirectory(dir)).toEqual({
      items: output.size - 2,
      components: 16,
    });
    expect(findDrift(dir, output)).toEqual([]);
    writeFileSync(path.join(dir, "approval-card.json"), "{}\n");
    rmSync(path.join(dir, "composer.json"));
    writeFileSync(path.join(dir, "obsolete.json"), "{}\n");
    expect(findDrift(dir, output)).toEqual([
      "changed: approval-card.json",
      "missing: composer.json",
      "stale: obsolete.json",
    ]);
    writeRegistry(dir, output);
    expect(existsSync(path.join(dir, "obsolete.json"))).toBe(false);
    expect(findDrift(dir, output)).toEqual([]);
  });

  it("fails on unresolved imports, unknown dependencies, and invalid manifests", () => {
    const dir = fixture();
    const file = path.join(dir, "packages/ui/src/components/composer/index.tsx");
    const original = readFileSync(file, "utf8");
    writeFileSync(file, original + '\nimport "./does-not-exist.js";\n');
    expect(() => generateRegistry({ root: dir })).toThrow(/Unresolved internal import/);
    writeFileSync(file, original);

    const manifestFile = path.join(dir, "packages/ui/src/components/composer/manifest.json");
    const manifest = JSON.parse(readFileSync(manifestFile, "utf8")) as Record<string, unknown>;
    writeFileSync(
      manifestFile,
      JSON.stringify({ ...manifest, registryDependencies: ["missing-item"] }),
    );
    expect(() => generateRegistry({ root: dir })).toThrow(/Unknown registry dependency/);
    writeFileSync(
      manifestFile,
      JSON.stringify({ ...manifest, registryDependencies: ["composer", "message-thread"] }),
    );
    expect(() => generateRegistry({ root: dir })).not.toThrow();
    writeFileSync(manifestFile, JSON.stringify({ ...manifest, type: "invalid" }));
    expect(() => generateRegistry({ root: dir })).toThrow();
  });

  it("detects cyclic registry dependencies", () => {
    const dir = fixture();
    const file = path.join(dir, "packages/ui/src/components/tool-call-card/manifest.json");
    const manifest = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    writeFileSync(file, JSON.stringify({ ...manifest, registryDependencies: ["approval-card"] }));
    expect(() => generateRegistry({ root: dir })).toThrow(/Cyclic registry dependency/);
  });
});

describe("AST import rewriting", () => {
  it("rewrites static, re-export, dynamic, require, and type imports without changing other strings", () => {
    const source = [
      '"use client";',
      '// import "./keep.js";',
      'import { a } from "./a.js";',
      'export { b } from "./b.js";',
      'export * from "./c.js";',
      'const d = import("./d.js");',
      'const e = require("./e.js");',
      'type F = import("./f.js").F;',
      'const text = "./a.js";',
    ].join("\n");
    const result = rewriteModules(source, "test.tsx", (s) => "@/mapped/" + s.slice(2, -3));
    expect(result).toContain('// import "./keep.js";');
    expect(result).toContain('const text = "./a.js";');
    expect(getModuleReferences(result).map((r) => r.specifier)).toEqual([
      "@/mapped/a",
      "@/mapped/b",
      "@/mapped/c",
      "@/mapped/d",
      "@/mapped/e",
      "@/mapped/f",
    ]);
  });

  it("rejects syntax errors", () => {
    expect(() => getModuleReferences("import x from ;", "bad.ts")).toThrow(
      /Failed to parse bad.ts/,
    );
  });
});
