#!/usr/bin/env node
// Reports each @avrel/ui subpath with external dependencies excluded and bundled.
// Lazy-loaded Shiki chunks are reported separately because they are not part of the initial load.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const tsupRequire = createRequire(require.resolve("tsup/package.json"));
let esbuild;
try {
  esbuild = require("esbuild");
} catch {
  esbuild = tsupRequire("esbuild");
}

const pkg = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8"));
const entries = [
  "theme-provider",
  "streaming-message",
  "message-thread",
  "composer",
  "thread-sidebar",
  "reasoning-block",
  "tool-call-card",
  "plan-tracker",
  "subagent-activity",
  "approval-card",
  "question-card",
  "draft-review-card",
  "inline-form-card",
  "artifact-pane",
  "citation-drawer",
  "connector-status-bar",
  "streaming-message/connected",
  "message-thread/connected",
  "composer/connected",
  "thread-sidebar/connected",
  "reasoning-block/connected",
  "tool-call-card/connected",
  "plan-tracker/connected",
  "subagent-activity/connected",
  "approval-card/connected",
  "question-card/connected",
  "draft-review-card/connected",
  "inline-form-card/connected",
  "artifact-pane/connected",
  "citation-drawer/connected",
  "connector-status-bar/connected",
];

const externals = [
  ...Object.keys(pkg.dependencies ?? {}),
  ...Object.keys(pkg.peerDependencies ?? {}),
];

function externalPlugin() {
  return {
    name: "external-dependencies",
    setup(build) {
      build.onResolve({ filter: /^[^./]/ }, (args) => {
        if (path.isAbsolute(args.path)) return undefined;
        if (externals.some((name) => args.path === name || args.path.startsWith(`${name}/`))) {
          return { path: args.path, external: true };
        }
        return undefined;
      });
    },
  };
}

async function measure(entry, bundled) {
  const result = await esbuild.build({
    absWorkingDir: pkgDir,
    entryPoints: [path.join(pkgDir, "dist", `${entry}.js`)],
    bundle: true,
    write: false,
    outdir: path.join(pkgDir, "dist", ".size-report"),
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    splitting: true,
    metafile: true,
    logLevel: "silent",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: bundled ? [] : [externalPlugin()],
  });
  const files = new Map(
    result.outputFiles.map((file) => [
      path.relative(pkgDir, file.path).split(path.sep).join("/"),
      file,
    ]),
  );
  const outputs = result.metafile.outputs;
  const find = (key) => {
    if (files.has(key)) return files.get(key);
    for (const [name, file] of files) if (name.endsWith(key) || key.endsWith(name)) return file;
    throw new Error(`Missing output ${key}`);
  };
  const start = Object.keys(outputs).find((key) =>
    outputs[key].entryPoint?.endsWith(`dist/${entry}.js`),
  );
  if (!start) throw new Error(`Missing entry ${entry}`);
  const seen = new Set();
  const visit = (key) => {
    if (seen.has(key)) return;
    seen.add(key);
    for (const item of outputs[key].imports) {
      if (item.kind !== "dynamic-import" && !item.external) visit(item.path);
    }
  };
  visit(start);
  let bytes = 0;
  for (const key of seen) bytes += gzipSync(find(key).contents).length;
  return bytes;
}

const kb = (bytes) => `${(bytes / 1000).toFixed(2)} KB`;
const rows = [];
for (const entry of entries) {
  const excluded = await measure(entry, false);
  const bundled = await measure(entry, true);
  rows.push({
    entry: `@avrel/ui/${entry}`,
    "externals excluded": kb(excluded),
    "externals bundled": kb(bundled),
  });
}
console.table(rows);
