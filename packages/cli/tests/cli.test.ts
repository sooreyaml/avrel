import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import os from "node:os";
import { stripVTControlCharacters } from "node:util";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { main } from "../src/index.js";
import type { Context } from "../src/context.js";
import { detectPackageManager, installCommand, parseDependency } from "../src/pm.js";
import { unifiedDiff } from "../src/unified-diff.js";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const registry = path.join(repo, "apps/showcase/public/r");

let cwd: string;
let temp: string;
let logs: string[];
let errors: string[];
let installs: Array<{ pm: string; deps: string[]; dev: boolean }>;
let server: http.Server | undefined;

function write(file: string, content: unknown): void {
  const full = path.join(cwd, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, typeof content === "string" ? content : JSON.stringify(content, null, 2));
}
function read(file: string): string {
  return readFileSync(path.join(cwd, file), "utf8");
}
function json<T = Record<string, unknown>>(file: string): T {
  return JSON.parse(read(file)) as T;
}

function project(kind: "next" | "vite" | "vite3" = "next"): void {
  if (kind === "next") {
    write("package.json", {
      name: "consumer",
      dependencies: { next: "^16", react: "^19", tailwindcss: "^4.0.0" },
    });
    write("pnpm-lock.yaml", "");
    write("tsconfig.json", { compilerOptions: { paths: { "@/*": ["./*"] } } });
    write(
      "app/layout.tsx",
      "export default function Layout({ children }: { children: React.ReactNode }) { return children; }\n",
    );
    write("app/globals.css", '@import "tailwindcss";\n\nbody { margin: 0; }\n');
  } else {
    write("package.json", {
      name: "consumer",
      dependencies: { react: "^19" },
      devDependencies: { vite: "^7", tailwindcss: kind === "vite3" ? "^3.4.0" : "^4.0.0" },
    });
    write("yarn.lock", "");
    write("tsconfig.json", { compilerOptions: {} });
    write("src/main.tsx", 'import "./index.css";\n');
    write(
      "src/index.css",
      kind === "vite3"
        ? "@tailwind base;\n@tailwind components;\n@tailwind utilities;\n"
        : '@import "tailwindcss";\n',
    );
    write(
      "vite.config.ts",
      'import { defineConfig } from "vite";\nexport default defineConfig({ plugins: [] });\n',
    );
    if (kind === "vite3") {
      write(
        "tailwind.config.ts",
        'export default {\n  content: ["./src/**/*.{ts,tsx}"],\n  theme: { extend: {} },\n};\n',
      );
    }
  }
}

async function cli(args: string[], overrides: Partial<Context> = {}): Promise<number> {
  return main([...args, "--cwd", cwd], {
    env: {},
    interactive: false,
    log: (m) => logs.push(m),
    error: (m) => errors.push(m),
    install: (pm, deps, options) => {
      installs.push({ pm, deps: [...deps], dev: options.dev });
      const pkg = json<{
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      }>("package.json");
      const field = options.dev ? "devDependencies" : "dependencies";
      pkg[field] ??= {};
      for (const dep of deps) {
        const { name } = parseDependency(dep);
        pkg[field][name] = "*";
      }
      write("package.json", pkg);
    },
    ...overrides,
  });
}

async function init(extra: string[] = []): Promise<void> {
  const code = await cli(["init", "--yes", "--registry-url", registry, ...extra]);
  expect(code, errors.join("\n")).toBe(0);
}

beforeEach(() => {
  temp = mkdtempSync(path.join(os.tmpdir(), "avrel-cli-"));
  cwd = path.join(temp, "project");
  mkdirSync(cwd);
  logs = [];
  errors = [];
  installs = [];
});

afterEach(async () => {
  if (server) {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    server = undefined;
  }
  rmSync(temp, { recursive: true, force: true });
});

describe("avrel init", () => {
  it("initializes a Next.js Tailwind v4 project and is idempotent", async () => {
    project("next");
    await init();
    const config = json("avrel.json");
    expect(config).toMatchObject({
      framework: "next",
      packageManager: "pnpm",
      theme: "minimal",
      tailwind: { version: 4, css: "app/globals.css" },
      paths: { components: "components/avrel" },
    });
    const css = read("app/globals.css");
    expect(css).toContain("--avrel-bg:");
    expect(css).toContain("body { margin: 0; }");
    expect(read("app/layout.tsx")).toContain('import "./globals.css";');
    await init();
    expect(read("app/globals.css")).toBe(css);
  });

  it("initializes a Vite Tailwind v3 project with a selected theme and preset", async () => {
    project("vite3");
    await init(["--theme", "studio", "--with-adapters"]);
    expect(json("avrel.json")).toMatchObject({
      framework: "vite",
      packageManager: "yarn",
      theme: "studio",
      tailwind: { version: 3 },
      paths: { components: "src/components/avrel" },
    });
    const css = read("src/index.css");
    expect(css).toContain('data-avrel-theme="studio"');
    expect(css).toContain(":root:not([data-avrel-theme], [data-avrel-preset])");
    expect(css).not.toContain("@theme inline");
    expect(read("tailwind.config.ts")).toContain("avrelTailwindPreset");
    expect(existsSync(path.join(cwd, "src/lib/avrel/tailwind-preset.ts"))).toBe(true);
    expect(read("vite.config.ts")).toContain("avrelAliases");
    expect(installs).toEqual([
      { pm: "yarn", deps: ["@avrel/adapters", "@avrel/protocol"], dev: false },
    ]);
  });

  it("supports custom directories and rewrites imports to custom aliases", async () => {
    project("vite");
    await init(["--components-dir", "src/ui/agents", "--utils-path", "src/shared/cn"]);
    expect(await cli(["add", "reasoning-block", "--yes"])).toBe(0);
    const content = read("src/ui/agents/reasoning-block/index.tsx");
    expect(content).toContain("@/shared/cn");
    expect(content).toContain("@/ui/agents/_primitives/");
    expect(content).not.toContain("@/components/avrel");
    expect(existsSync(path.join(cwd, "src/shared/cn.ts"))).toBe(true);
    const tsconfig = json<{ compilerOptions: { paths: Record<string, string[]> } }>(
      "tsconfig.json",
    );
    expect(tsconfig.compilerOptions.paths["@/ui/agents/*"]).toEqual(["./src/ui/agents/*"]);
  });

  it("prompts in interactive mode", async () => {
    project("next");
    const code = await cli(["init", "--registry-url", registry], {
      interactive: true,
      select: async () => "terminal",
      confirm: async () => false,
    });
    expect(code).toBe(0);
    expect(json("avrel.json").theme).toBe("terminal");
  });

  it("protects an existing theme and switches only with --overwrite", async () => {
    project("next");
    await init();
    const before = read("app/globals.css");
    expect(await cli(["init", "--yes", "--theme", "terminal"])).toBe(1);
    expect(read("app/globals.css")).toBe(before);
    expect(await cli(["init", "--yes", "--theme", "terminal", "--overwrite"])).toBe(0);
    expect(read("app/globals.css")).toContain("avrel:theme:start terminal");
    expect(read("app/globals.css")).not.toContain("avrel:theme:start minimal");
  });

  it("rejects invalid themes and paths outside the project", async () => {
    project("next");
    expect(await cli(["init", "--yes", "--theme", "unknown", "--registry-url", registry])).toBe(1);
    expect(
      await cli(["init", "--yes", "--components-dir", "../outside", "--registry-url", registry]),
    ).toBe(1);
    expect(existsSync(path.join(cwd, "avrel.json"))).toBe(false);
  });

  it("does not write anything during a dry run", async () => {
    project("next");
    expect(await cli(["init", "--yes", "--dry-run", "--registry-url", registry])).toBe(0);
    expect(existsSync(path.join(cwd, "avrel.json"))).toBe(false);
    expect(read("app/globals.css")).not.toContain("--avrel-bg");
  });
});

describe("avrel add", () => {
  it("installs transitive dependencies and installs only missing npm packages", async () => {
    project("next");
    await init();
    expect(await cli(["add", "approval-card", "--yes"])).toBe(0);
    for (const file of [
      "components/avrel/approval-card/index.tsx",
      "components/avrel/tool-call-card/index.tsx",
      "components/avrel/theme-provider/index.tsx",
      "components/avrel/_primitives/dialog.tsx",
      "lib/utils.ts",
    ]) {
      expect(existsSync(path.join(cwd, file)), file).toBe(true);
    }
    const installed = installs.flatMap((i) => i.deps);
    expect(installed).toContainEqual(expect.stringMatching(/^@radix-ui\/react-dialog@/));
    expect(installed).not.toContain("@avrel/adapters");
    expect(read("app/globals.css")).toContain(
      '@import "../components/avrel/approval-card/approval-card.css";',
    );

    installs = [];
    expect(await cli(["add", "approval-card", "--yes"])).toBe(0);
    expect(installs).toEqual([]);
    expect(await cli(["add", "approval-card", "--yes", "--connected"])).toBe(0);
    expect(existsSync(path.join(cwd, "components/avrel/approval-card/connected.tsx"))).toBe(true);
    const adapters = JSON.parse(
      readFileSync(path.join(repo, "packages/adapters/package.json"), "utf8"),
    ) as { version: string };
    expect(installs.flatMap((i) => i.deps)).toContain("@avrel/adapters@^" + adapters.version);
  });

  it("preserves the theme selected during initialization", async () => {
    project("vite");
    await init(["--theme", "terminal"]);
    expect(await cli(["add", "composer", "--yes", "--skip-install"])).toBe(0);
    const css = read("src/index.css");
    expect(css).toContain("avrel:theme:start terminal");
    expect(css).not.toContain("avrel:theme:start minimal");
    expect(json<{ installed: string[] }>("avrel.json").installed).not.toContain("theme-minimal");
    expect(installs).toEqual([]);
  });

  it("adds all components, including theme-provider", async () => {
    project("next");
    await init();
    expect(await cli(["add", "--all", "--yes", "--connected"]), errors.join("\n")).toBe(0);
    logs = [];
    expect(await cli(["list", "--json"])).toBe(0);
    const entries = JSON.parse(logs.join("\n")) as Array<{ installed: boolean }>;
    expect(entries).toHaveLength(16);
    expect(entries.every((e) => e.installed)).toBe(true);
  });

  it("tracks theme-provider separately from themes when switching themes", async () => {
    project("next");
    await init();
    expect(await cli(["add", "theme-provider", "--yes"]), errors.join("\n")).toBe(0);
    expect(json<{ installed: string[] }>("avrel.json").installed).toContain("theme-provider");
    expect(await cli(["add", "theme-studio", "--yes", "--overwrite"]), errors.join("\n")).toBe(0);
    const installed = json<{ installed: string[] }>("avrel.json").installed;
    expect(installed).toContain("theme-provider");
    expect(installed).toContain("theme-studio");
    expect(installed).not.toContain("theme-minimal");
    const file = "components/avrel/theme-provider/index.tsx";
    write(file, read(file) + "\n// local theme provider change\n");
    logs = [];
    expect(await cli(["diff", "--exit-code"])).toBe(1);
    expect(logs.join("\n")).toContain("local theme provider change");
  });

  it("refuses to overwrite local edits without --overwrite", async () => {
    project("next");
    await init();
    await cli(["add", "approval-card", "--yes"]);
    const file = "components/avrel/approval-card/index.tsx";
    const original = read(file);
    write(file, original + "\n// local customization\n");
    rmSync(path.join(cwd, "components/avrel/tool-call-card/index.tsx"));

    expect(await cli(["add", "approval-card", "--yes"])).toBe(1);
    expect(read(file)).toContain("local customization");
    expect(existsSync(path.join(cwd, "components/avrel/tool-call-card/index.tsx"))).toBe(false);
    expect(errors.join("\n")).toContain("--- a/" + file);

    expect(await cli(["add", "approval-card", "--yes", "--skip-conflicts"])).toBe(0);
    expect(read(file)).toContain("local customization");
    expect(existsSync(path.join(cwd, "components/avrel/tool-call-card/index.tsx"))).toBe(true);

    expect(await cli(["add", "approval-card", "--yes", "--overwrite"])).toBe(0);
    expect(read(file)).toBe(original);
  });

  it("asks before overwriting in interactive mode", async () => {
    project("next");
    await init();
    await cli(["add", "composer", "--yes"]);
    const file = "components/avrel/composer/index.tsx";
    write(file, read(file) + "\n// edited\n");
    let asked = 0;
    const code = await cli(["add", "composer"], {
      interactive: true,
      confirm: async () => {
        asked += 1;
        return false;
      },
    });
    expect(code).toBe(0);
    expect(asked).toBe(1);
    expect(read(file)).toContain("// edited");
  });

  it("preserves an existing utility module that does not define cn", async () => {
    project("next");
    write("lib/utils.ts", "export const existing = 1;\n");
    await init();
    expect(await cli(["add", "composer", "--yes"])).toBe(0);
    expect(read("lib/utils.ts")).toContain("export const existing = 1;");
    expect(read("lib/utils.ts")).toContain("export function cn");
    expect(await cli(["add", "composer", "--yes"])).toBe(0);
    logs = [];
    expect(await cli(["diff"])).toBe(0);
    expect(logs.join("\n")).toContain("No differences");
  });

  it("fails before writing when a dependency installation fails", async () => {
    project("next");
    await init();
    const code = await cli(["add", "composer", "--yes"], {
      install: () => {
        throw new Error("install failed");
      },
    });
    expect(code).toBe(1);
    expect(errors.join("\n")).toContain("install failed");
    expect(existsSync(path.join(cwd, "components/avrel/composer/index.tsx"))).toBe(false);
  });

  it("rejects malicious registry paths and symbolic links", async () => {
    project("next");
    await init();
    const local = path.join(temp, "registry");
    cpSync(registry, local, { recursive: true });
    const file = path.join(local, "composer.json");
    const data = JSON.parse(readFileSync(file, "utf8")) as { files: Array<{ target: string }> };
    const first = data.files[0];
    if (!first) throw new Error("empty fixture");
    first.target = "../escaped.ts";
    writeFileSync(file, JSON.stringify(data));
    expect(await cli(["add", "composer", "--yes", "--registry-url", local])).toBe(1);
    expect(existsSync(path.join(temp, "escaped.ts"))).toBe(false);

    const outside = path.join(temp, "outside");
    mkdirSync(outside);
    symlinkSync(outside, path.join(cwd, "components"));
    expect(await cli(["add", "composer", "--yes"])).toBe(1);
    expect(errors.join("\n")).toMatch(/symbolic link/);
  });

  it("detects registry cycles", async () => {
    project("next");
    await init();
    const local = path.join(temp, "registry");
    cpSync(registry, local, { recursive: true });
    const file = path.join(local, "avrel-utils.json");
    const data = JSON.parse(readFileSync(file, "utf8")) as { registryDependencies: string[] };
    data.registryDependencies = ["avrel-utils"];
    writeFileSync(file, JSON.stringify(data));
    expect(await cli(["add", "composer", "--yes", "--registry-url", local])).toBe(1);
    expect(errors.join("\n")).toContain("Cyclic registry dependency");
  });
});

describe("remote and file registries", () => {
  it("installs from an HTTP registry and reports HTTP errors", async () => {
    const requests: string[] = [];
    server = http.createServer((req, res) => {
      const name = path.basename(req.url ?? "");
      requests.push(name);
      const file = path.join(registry, name);
      if (!existsSync(file)) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(readFileSync(file));
    });
    await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("server did not start");
    const url = "http://127.0.0.1:" + address.port + "/r";

    project("vite");
    expect(await cli(["init", "--yes", "--registry-url", url])).toBe(0);
    expect(json("avrel.json").registry).toBe(url);
    expect(await cli(["add", url + "/streaming-message.json", "--yes"])).toBe(0);
    expect(existsSync(path.join(cwd, "src/components/avrel/streaming-message/index.tsx"))).toBe(
      true,
    );
    expect(requests).toContain("streaming-message.json");

    expect(await cli(["add", "does-not-exist", "--yes"])).toBe(1);
    expect(errors.join("\n")).toContain("HTTP 404");
  });

  it("supports file URLs and AVREL_REGISTRY_URL", async () => {
    project("next");
    expect(
      await cli(["init", "--yes"], { env: { AVREL_REGISTRY_URL: pathToFileURL(registry).href } }),
    ).toBe(0);
    expect(
      await cli(["add", "composer", "--yes", "--skip-install"], {
        env: { AVREL_REGISTRY_URL: pathToFileURL(path.join(registry, "registry.json")).href },
      }),
    ).toBe(0);
  });

  it("reports a missing registry instead of an empty list", async () => {
    project("next");
    expect(await cli(["list", "--registry-url", path.join(temp, "missing")])).toBe(1);
    expect(errors.join("\n")).toContain("Registry file not found");
  });
});

describe("avrel list and diff", () => {
  it("lists 16 components grouped by layer with installation status", async () => {
    project("next");
    await init();
    await cli(["add", "composer", "--yes"]);
    logs = [];
    expect(await cli(["list"])).toBe(0);
    // CI enables terminal colors; assert against the visible text.
    const output = stripVTControlCharacters(logs.join("\n"));
    expect(output).toContain("Chat & Streaming");
    expect(output).toContain("Human-in-the-Loop");
    expect(output).toMatch(/composer\s+installed/);
    expect(output).toMatch(/approval-card\s+not installed/);
  });

  it("renders unified diffs for modified and missing files", async () => {
    project("next");
    await init();
    await cli(["add", "composer", "--yes"]);
    logs = [];
    expect(await cli(["diff", "composer", "--exit-code"])).toBe(0);

    const file = "components/avrel/composer/index.tsx";
    write(file, read(file).replace('"use client";', '"use client";\n// changed locally'));
    rmSync(path.join(cwd, "components/avrel/composer/composer.css"));
    logs = [];
    expect(await cli(["diff", "composer", "--exit-code"])).toBe(1);
    const output = logs.join("\n");
    expect(output).toContain("--- a/" + file);
    expect(output).toContain("-// changed locally");
    expect(output).toContain("--- /dev/null");
    expect(output).toContain("+++ b/components/avrel/composer/composer.css");
  });

  it("detects changes to injected theme tokens", async () => {
    project("next");
    await init();
    write(
      "app/globals.css",
      read("app/globals.css").replace("--avrel-space-1: 0.25rem;", "--avrel-space-1: 1rem;"),
    );
    logs = [];
    expect(await cli(["diff", "--json"])).toBe(0);
    const result = JSON.parse(logs.join("\n")) as {
      changed: number;
      files: Array<{ path: string }>;
    };
    expect(result.changed).toBe(1);
    expect(result.files[0]?.path).toBe("app/globals.css");
  });

  it("produces separate hunks for distant changes", () => {
    const before = Array.from({ length: 30 }, (_, i) => "line " + i).join("\n") + "\n";
    const after = before.replace("line 2\n", "changed 2\n").replace("line 25\n", "changed 25\n");
    const result = unifiedDiff("a.txt", before, after);
    expect(result.match(/^@@/gm)).toHaveLength(2);
    expect(unifiedDiff("a.txt", before, before)).toBe("");
  });
});

describe("package manager detection", () => {
  it.each([
    ["pnpm-lock.yaml", "pnpm"],
    ["yarn.lock", "yarn"],
    ["bun.lock", "bun"],
    ["bun.lockb", "bun"],
    ["package-lock.json", "npm"],
  ] as const)("detects %s", (lock, expected) => {
    write(lock, "");
    expect(detectPackageManager(cwd, {})).toBe(expected);
  });

  it("prefers packageManager and builds safe install commands", () => {
    write("package.json", { packageManager: "bun@1.2.0" });
    write("package-lock.json", "");
    expect(detectPackageManager(cwd, {})).toBe("bun");
    expect(installCommand("npm", ["clsx"], true)).toEqual({
      command: "npm",
      args: ["install", "--save-dev", "clsx"],
    });
    expect(() => parseDependency("clsx; rm -rf /")).toThrow(/unsafe/);
    expect(() => parseDependency("--registry=evil")).toThrow(/unsafe/);
  });
});
