#!/usr/bin/env node
// AVR-040 / AVR-041: dual-distribution consumer smoke tests in isolated Next.js and Vite apps.
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { values } = parseArgs({
  options: {
    react: { type: "string", default: "19" },
    framework: { type: "string", default: "all" },
    flow: { type: "string", default: "all" },
    "skip-build": { type: "boolean", default: false },
    keep: { type: "boolean", default: false },
    concurrency: { type: "string", default: "3" },
    help: { type: "boolean", default: false },
  },
});

if (values.help) {
  console.log(
    "Usage: node scripts/smoke-test-consumers.mjs [--react 18|19] [--framework next|vite|all] [--flow npm|avrel|shadcn|all] [--skip-build] [--keep] [--concurrency 3]",
  );
  process.exit(0);
}

const reactMajor = values.react;
if (!["18", "19"].includes(reactMajor)) throw new Error("--react must be 18 or 19");
const frameworks = values.framework === "all" ? ["next", "vite"] : [values.framework];
const flows = values.flow === "all" ? ["npm", "avrel", "shadcn"] : [values.flow];
for (const f of frameworks)
  if (!["next", "vite"].includes(f)) throw new Error("Unknown framework: " + f);
for (const f of flows)
  if (!["npm", "avrel", "shadcn"].includes(f)) throw new Error("Unknown flow: " + f);

const SHADCN_VERSION = "4.24.1";
const temp = mkdtempSync(path.join(os.tmpdir(), "avrel-consumers-"));
const registryDir = path.join(root, "apps/showcase/public/r");
const packages = new Map();
const tarballs = new Map();
let server;
let baseUrl = "";

function write(dir, file, content) {
  const full = path.join(dir, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(
    full,
    typeof content === "string" ? content : JSON.stringify(content, null, 2) + "\n",
  );
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function run(command, args, { cwd = root, env = process.env, label = "setup" } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (d) => (output += d.toString()));
    child.stderr.on("data", (d) => (output += d.toString()));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(output);
      else {
        const tail = output.split("\n").slice(-120).join("\n");
        reject(
          new Error(
            "[" + label + "] " + command + " " + args.join(" ") + " failed (" + code + ")\n" + tail,
          ),
        );
      }
    });
  });
}

async function packAll() {
  const dir = path.join(temp, "tarballs");
  mkdirSync(dir, { recursive: true });
  for (const folder of ["protocol", "adapters", "ui", "cli"]) {
    const pkgDir = path.join(root, "packages", folder);
    const { stdout } = await exec("pnpm", ["pack", "--pack-destination", dir, "--json"], {
      cwd: pkgDir,
    });
    let filename;
    try {
      filename = JSON.parse(stdout).filename;
    } catch {
      filename = stdout.trim().split("\n").pop();
    }
    if (!filename || !existsSync(filename)) {
      const candidates = readdirSync(dir).filter((f) => f.endsWith(".tgz"));
      throw new Error(
        "Could not locate packed tarball for " +
          folder +
          ": " +
          stdout +
          " " +
          candidates.join(","),
      );
    }
    const manifest = JSON.parse(
      (
        await exec("tar", ["-xOzf", filename, "package/package.json"], {
          maxBuffer: 10 * 1024 * 1024,
        })
      ).stdout,
    );
    const data = readFileSync(filename);
    const tarName = path.basename(filename);
    tarballs.set(tarName, data);
    packages.set(manifest.name, { manifest, data, tarName, filename });
  }
}

async function startServer() {
  server = http.createServer((req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const decoded = decodeURIComponent(url.pathname);
      if (decoded.startsWith("/r/")) {
        const name = decoded.slice(3);
        const file = path.join(registryDir, name);
        if (!/^[a-z0-9-]+\.json$/.test(name) || !existsSync(file)) {
          res.writeHead(404).end("Not found");
          return;
        }
        res.writeHead(200, {
          "content-type": "application/json",
          "access-control-allow-origin": "*",
        });
        res.end(readFileSync(file));
        return;
      }
      if (decoded.startsWith("/npm-tarballs/")) {
        const data = tarballs.get(decoded.slice("/npm-tarballs/".length));
        if (!data) {
          res.writeHead(404).end("Not found");
          return;
        }
        res.writeHead(200, { "content-type": "application/octet-stream" });
        res.end(data);
        return;
      }
      if (decoded.startsWith("/npm/")) {
        const name = decoded.slice(5);
        const pkg = packages.get(name);
        if (!pkg) {
          res
            .writeHead(404, { "content-type": "application/json" })
            .end(JSON.stringify({ error: "not found" }));
          return;
        }
        const version = pkg.manifest.version;
        const dist = {
          tarball: baseUrl + "/npm-tarballs/" + pkg.tarName,
          shasum: createHash("sha1").update(pkg.data).digest("hex"),
          integrity: "sha512-" + createHash("sha512").update(pkg.data).digest("base64"),
        };
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            name,
            "dist-tags": { latest: version },
            versions: { [version]: { ...pkg.manifest, dist } },
          }),
        );
        return;
      }
      res.writeHead(404).end("Not found");
    } catch (error) {
      res.writeHead(500).end(String(error));
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not start smoke test server");
  baseUrl = "http://127.0.0.1:" + address.port;
}

function consumerEnv() {
  const env = { ...process.env };
  // Keep consumer installs independent from the surrounding pnpm workspace.
  for (const key of Object.keys(env)) {
    if (
      key.startsWith("npm_config_") ||
      key.startsWith("NPM_CONFIG_") ||
      key === "npm_execpath" ||
      key === "npm_lifecycle_event" ||
      key === "npm_node_execpath" ||
      key === "INIT_CWD" ||
      key === "AVREL_REGISTRY_URL"
    ) {
      delete env[key];
    }
  }
  env.CI = "1";
  env.NEXT_TELEMETRY_DISABLED = "1";
  env.npm_config_audit = "false";
  env.npm_config_fund = "false";
  env.npm_config_update_notifier = "false";
  env["npm_config_@avrel:registry"] = baseUrl + "/npm/";
  return env;
}

function scaffold(dir, framework) {
  const react = reactMajor === "18" ? "18.3.1" : "^19.0.0";
  const types = reactMajor === "18" ? "^18.3.0" : "^19.0.0";
  const dependencies = { react, "react-dom": react };
  const devDependencies = {
    "@types/react": types,
    "@types/react-dom": types,
    "@types/node": "^22.19.0",
    typescript: "5.9.3",
  };
  if (framework === "next") {
    dependencies.next = "^16.0.0";
  } else {
    devDependencies.vite = "^7.0.0";
    devDependencies["@vitejs/plugin-react"] = "^5.0.0";
  }
  write(dir, "package.json", {
    name: "avrel-consumer-" + framework,
    private: true,
    version: "0.0.0",
    type: "module",
    scripts: framework === "next" ? { build: "next build" } : { build: "vite build" },
    dependencies,
    devDependencies,
  });
  write(
    dir,
    ".npmrc",
    "@avrel:registry=" + baseUrl + "/npm/\naudit=false\nfund=false\nupdate-notifier=false\n",
  );

  if (framework === "next") {
    write(dir, "tsconfig.json", {
      compilerOptions: {
        target: "ES2022",
        lib: ["dom", "dom.iterable", "esnext"],
        allowJs: true,
        skipLibCheck: true,
        strict: true,
        noEmit: true,
        esModuleInterop: true,
        module: "esnext",
        moduleResolution: "bundler",
        resolveJsonModule: true,
        isolatedModules: true,
        jsx: "react-jsx",
        incremental: true,
        plugins: [{ name: "next" }],
        paths: { "@/*": ["./src/*"] },
      },
      include: ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
      exclude: ["node_modules"],
    });
    write(dir, "next.config.mjs", "export default {};\n");
    write(
      dir,
      "src/app/layout.tsx",
      'import "./globals.css";\n\nexport default function RootLayout({ children }: { children: React.ReactNode }) {\n  return (\n    <html lang="en">\n      <body>{children}</body>\n    </html>\n  );\n}\n',
    );
    write(dir, "src/app/globals.css", "body { margin: 0; }\n");
  } else {
    write(dir, "tsconfig.json", {
      compilerOptions: {
        target: "ES2022",
        lib: ["ES2022", "DOM", "DOM.Iterable"],
        module: "ESNext",
        moduleResolution: "bundler",
        jsx: "react-jsx",
        strict: true,
        skipLibCheck: true,
        noEmit: true,
        esModuleInterop: true,
        isolatedModules: true,
        types: ["vite/client"],
        paths: { "@/*": ["./src/*"] },
      },
      include: ["src"],
    });
    write(
      dir,
      "vite.config.ts",
      'import { defineConfig } from "vite";\nimport react from "@vitejs/plugin-react";\n\nexport default defineConfig({\n  plugins: [react()],\n});\n',
    );
    write(
      dir,
      "index.html",
      '<!doctype html>\n<html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>Avrel consumer</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>\n',
    );
    write(
      dir,
      "src/main.tsx",
      'import { createRoot } from "react-dom/client";\nimport App from "./App";\nimport "./index.css";\n\ncreateRoot(document.getElementById("root")!).render(<App />);\n',
    );
    write(dir, "src/index.css", "body { margin: 0; }\n");
  }
}

function writeUsage(dir, framework, flow, all) {
  const lines = ['"use client";', ""];
  if (flow === "npm") {
    lines.push(
      'import { ApprovalCard } from "@avrel/ui/approval-card";',
      'import { StreamingMessage } from "@avrel/ui/streaming-message";',
      'import { ConnectedApprovalCard } from "@avrel/ui/approval-card/connected";',
    );
  } else {
    lines.push(
      'import { ApprovalCard } from "@/components/avrel/approval-card";',
      'import { StreamingMessage } from "@/components/avrel/streaming-message";',
      'import { ConnectedApprovalCard } from "@/components/avrel/approval-card/connected";',
    );
  }
  if (all) {
    const catalog = readJson(path.join(registryDir, "registry.json"));
    let i = 0;
    for (const item of catalog.items) {
      if (item.meta?.avrel?.kind !== "component") continue;
      const spec = flow === "npm" ? "@avrel/ui/" + item.name : "@/components/avrel/" + item.name;
      lines.push("import * as Component" + i + ' from "' + spec + '";');
      if (item.name !== "theme-provider") {
        lines.push("import * as Connected" + i + ' from "' + spec + '/connected";');
      }
      i += 1;
    }
    const refs = [];
    for (let j = 0; j < i; j += 1) {
      refs.push("Component" + j);
      if (
        catalog.items.filter((item) => item.meta?.avrel?.kind === "component")[j]?.name !==
        "theme-provider"
      )
        refs.push("Connected" + j);
    }
    lines.push("", "export const allComponents = [" + refs.join(", ") + "];");
  }
  lines.push(
    "",
    "export default function App() {",
    "  return (",
    "    <main>",
    '      <StreamingMessage content="Hello from **Avrel**." />',
    '      <ApprovalCard request={{ tool_name: "deploy", title: "Deploy changes", args: { branch: "dev" } }} onApprove={() => {}} onDeny={() => {}} />',
    "      <span hidden>{String(Boolean(ConnectedApprovalCard))}</span>",
    "    </main>",
    "  );",
    "}",
    "",
  );
  if (framework === "next") write(dir, "src/app/page.tsx", lines.join("\n"));
  else write(dir, "src/App.tsx", lines.join("\n"));
}

let shadcnPromise;
function getShadcn() {
  shadcnPromise ??= (async () => {
    const dir = path.join(temp, "shadcn-tool");
    write(dir, "package.json", { name: "avrel-shadcn-tool", private: true, version: "0.0.0" });
    await run("npm", ["install", "--no-audit", "--no-fund", "shadcn@" + SHADCN_VERSION], {
      cwd: dir,
      env: consumerEnv(),
      label: "shadcn-tool",
    });
    const manifest = readJson(path.join(dir, "node_modules/shadcn/package.json"));
    const bin = typeof manifest.bin === "string" ? manifest.bin : manifest.bin.shadcn;
    return path.join(dir, "node_modules/shadcn", bin);
  })();
  return shadcnPromise;
}

function collectCss(dir) {
  let result = "";
  if (!existsSync(dir)) return result;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) result += collectCss(full);
    else if (entry.name.endsWith(".css")) result += readFileSync(full, "utf8");
  }
  return result;
}

async function testConsumer(framework, flow) {
  const label = framework + "/" + flow + "/react" + reactMajor;
  const dir = path.join(temp, framework + "-" + flow);
  mkdirSync(dir, { recursive: true });
  const env = consumerEnv();
  const execIn = (command, args) => run(command, args, { cwd: dir, env, label });
  const started = Date.now();
  console.log("[" + label + "] starting");
  scaffold(dir, framework);
  await execIn("npm", ["install", "--no-audit", "--no-fund"]);

  if (flow === "npm") {
    await execIn("npm", [
      "install",
      "--no-audit",
      "--no-fund",
      "@avrel/ui",
      "@avrel/adapters",
      "@avrel/protocol",
    ]);
    // The npm distribution documents importing the package stylesheet once.
    const css = framework === "next" ? "src/app/globals.css" : "src/index.css";
    write(
      dir,
      css,
      '@import "@avrel/ui/styles.css";\n' + readFileSync(path.join(dir, css), "utf8"),
    );
  } else if (flow === "avrel") {
    const cli = packages.get("avrel");
    // Install the packed CLI so the test exercises the published binary and its bundled registry.
    await execIn("npm", ["install", "--no-audit", "--no-fund", "--save-dev", cli.filename]);
    const bin = path.join(dir, "node_modules/avrel/dist/index.js");
    await execIn(process.execPath, [
      bin,
      "init",
      "--yes",
      "--registry-url",
      baseUrl + "/r",
      "--with-adapters",
    ]);
    await execIn(process.execPath, [
      bin,
      "add",
      "approval-card",
      "streaming-message",
      "--yes",
      "--connected",
    ]);
    // Verify the remaining components as well, using the CLI's bundled registry.
    await execIn(process.execPath, [bin, "add", "--all", "--yes", "--connected"]);
    const listed = JSON.parse(await execIn(process.execPath, [bin, "list", "--json"]));
    if (listed.length !== 16 || listed.some((item) => !item.installed))
      throw new Error("[" + label + "] avrel list did not report all 16 components as installed");
    const diff = JSON.parse(await execIn(process.execPath, [bin, "diff", "--json"]));
    if (diff.changed !== 0)
      throw new Error("[" + label + "] unexpected differences after installation");
  } else if (flow === "shadcn") {
    if (framework === "vite") {
      // A standard shadcn Vite project already defines the @ alias.
      write(
        dir,
        "vite.config.ts",
        'import { fileURLToPath } from "node:url";\nimport { defineConfig } from "vite";\nimport react from "@vitejs/plugin-react";\n\nexport default defineConfig({\n  plugins: [react()],\n  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },\n});\n',
      );
    }
    write(dir, "components.json", {
      $schema: "https://ui.shadcn.com/schema.json",
      style: "new-york-v4",
      rsc: framework === "next",
      tsx: true,
      tailwind: {
        config: "",
        css: framework === "next" ? "src/app/globals.css" : "src/index.css",
        baseColor: "neutral",
        cssVariables: true,
        prefix: "",
      },
      aliases: {
        components: "@/components",
        utils: "@/lib/utils",
        ui: "@/components/ui",
        lib: "@/lib",
        hooks: "@/hooks",
      },
      iconLibrary: "lucide",
    });
    const shadcn = await getShadcn();
    await execIn(process.execPath, [
      shadcn,
      "add",
      baseUrl + "/r/approval-card.json",
      baseUrl + "/r/streaming-message.json",
      baseUrl + "/r/approval-card-connected.json",
      "--yes",
    ]);
  }

  writeUsage(dir, framework, flow, flow !== "shadcn");

  if (flow !== "npm") {
    const installed = path.join(dir, "src/components/avrel");
    if (!existsSync(path.join(installed, "approval-card/index.tsx")))
      throw new Error("[" + label + "] approval-card was not installed");
    const scan = (folder) => {
      for (const entry of readdirSync(folder, { withFileTypes: true })) {
        const full = path.join(folder, entry.name);
        if (entry.isDirectory()) scan(full);
        else if (/\.tsx?$/.test(entry.name)) {
          const content = readFileSync(full, "utf8");
          if (/["']@avrel\/ui(?:\/[^"']*)?["']/.test(content))
            throw new Error("[" + label + "] unresolved @avrel/ui import in " + full);
        }
      }
    };
    scan(installed);
  }

  const installedReact = readJson(path.join(dir, "node_modules/react/package.json")).version;
  if (!installedReact.startsWith(reactMajor + "."))
    throw new Error(
      "[" + label + "] expected React " + reactMajor + ", installed " + installedReact,
    );

  if (framework === "next") {
    // Next generates next-env.d.ts during build; create the standard reference before typechecking.
    write(
      dir,
      "next-env.d.ts",
      '/// <reference types="next" />\n/// <reference types="next/image-types/global" />\n',
    );
  }
  await execIn(process.execPath, [path.join(dir, "node_modules/typescript/bin/tsc"), "--noEmit"]);
  await execIn("npm", ["run", "build"]);

  const css = collectCss(path.join(dir, framework === "next" ? ".next/static" : "dist"));
  if (!css.includes("--avrel-bg") || !css.includes(".avrel-theme"))
    throw new Error("[" + label + "] production build does not contain Avrel styles");

  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log("[" + label + "] PASS (" + seconds + "s)");
  return { label, ok: true, seconds };
}

async function cleanup() {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (values.keep) console.log("Kept consumer apps in " + temp);
  else rmSync(temp, { recursive: true, force: true });
}

try {
  if (!values["skip-build"]) {
    console.log("Building Avrel packages and registry...");
    await run("pnpm", [
      "exec",
      "turbo",
      "run",
      "build",
      "--filter=./packages/protocol...",
      "--filter=./packages/adapters...",
      "--filter=./packages/ui...",
      "--filter=./packages/registry-builder...",
      "--filter=./packages/cli...",
    ]);
  }
  if (!existsSync(path.join(registryDir, "registry.json")))
    throw new Error("Registry is missing. Run pnpm registry:build.");
  await packAll();
  await startServer();

  const queue = frameworks.flatMap((framework) => flows.map((flow) => ({ framework, flow })));
  const results = [];
  const concurrency = Math.max(1, Number.parseInt(values.concurrency, 10) || 1);
  await Promise.all(
    Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
      while (queue.length > 0) {
        const job = queue.shift();
        if (!job) break;
        try {
          results.push(await testConsumer(job.framework, job.flow));
        } catch (error) {
          const label = job.framework + "/" + job.flow + "/react" + reactMajor;
          console.error(
            "[" + label + "] FAIL\n" + (error instanceof Error ? error.message : String(error)),
          );
          results.push({ label, ok: false });
        }
      }
    }),
  );
  console.log("\nConsumer smoke test summary:");
  for (const result of results.sort((a, b) => a.label.localeCompare(b.label)))
    console.log("  " + (result.ok ? "PASS " : "FAIL ") + result.label);
  if (results.some((r) => !r.ok)) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
  process.exitCode = 1;
} finally {
  await cleanup();
}
