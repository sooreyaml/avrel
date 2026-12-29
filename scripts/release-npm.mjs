#!/usr/bin/env node
// Packs, verifies and publishes the four public Avrel packages in dependency order.
// Modes: pack, local, bootstrap, trusted, auto. Use --dry-run to avoid publishing.
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const registry = "https://registry.npmjs.org/";
export const packages = [
  { dir: "protocol", name: "@avrel/protocol" },
  { dir: "adapters", name: "@avrel/adapters" },
  { dir: "ui", name: "@avrel/ui" },
  { dir: "cli", name: "avrel" },
];

/** @param {string} command @param {string[]} args @param {import('node:child_process').ExecFileSyncOptions} [options] */
function run(command, args, options = {}) {
  return String(
    execFileSync(command, args, {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 50 * 1024 * 1024,
      ...options,
    }),
  );
}

/** @param {unknown} value @returns {string[]} */
function exportTargets(value) {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(exportTargets);
  return [];
}

/**
 * @param {string} filename
 * @param {{name: string, version: string}} expected
 */
export function verifyTarball(filename, expected) {
  const entries = run("tar", ["-tzf", filename]).trim().split("\n");
  const files = new Set(
    entries.filter((e) => !e.endsWith("/")).map((e) => e.replace(/^package\//, "")),
  );
  const manifest = JSON.parse(run("tar", ["-xOzf", filename, "package/package.json"]));
  const id = expected.name + "@" + expected.version;
  /** @param {unknown} condition @param {string} message */
  const check = (condition, message) => {
    if (!condition) throw new Error(id + ": " + message);
  };
  check(
    manifest.name === expected.name && manifest.version === expected.version,
    "unexpected name or version",
  );
  check(!manifest.private, "package is private");
  check(manifest.license === "MIT", "missing MIT license");
  check(manifest.publishConfig?.access === "public", "public publish access is not configured");
  for (const required of ["README.md", "CHANGELOG.md", "LICENSE", "package.json"])
    check(files.has(required), "missing " + required);
  for (const entry of entries) {
    check(
      /^package\/(?:dist\/.*|README\.md|CHANGELOG\.md|LICENSE|package\.json)$/.test(entry) ||
        entry === "package/dist/",
      "unexpected file " + entry,
    );
    const parts = entry.split("/");
    check(
      !parts.includes("..") &&
        !parts.slice(1).some((p) => /^\.env(?:\.|$)|^\.npmrc$|\.(?:pem|key)$/.test(p)),
      "unsafe or sensitive file " + entry,
    );
  }
  for (const target of exportTargets(
    [manifest.exports, manifest.main, manifest.types, manifest.bin].filter(Boolean),
  ))
    check(files.has(target.replace(/^\.\//, "")), "missing export " + target);

  for (const field of [
    "dependencies",
    "peerDependencies",
    "optionalDependencies",
    "devDependencies",
  ]) {
    for (const [name, range] of Object.entries(manifest[field] ?? {})) {
      check(
        typeof range === "string" && !/^(?:workspace:|file:|link:|catalog:)/.test(range),
        "invalid " + field + " range for " + name + ": " + String(range),
      );
      if (field !== "devDependencies" && packages.some((p) => p.name === name))
        check(
          range === "^" + expected.version,
          name + " must use ^" + expected.version + ", got " + String(range),
        );
    }
  }
  return manifest;
}

/** @param {string} destination */
function packAll(destination) {
  mkdirSync(destination, { recursive: true });
  if (readdirSync(destination).some((f) => f.endsWith(".tgz")))
    throw new Error("Pack destination already contains tarballs: " + destination);
  for (const pkg of packages) {
    run("pnpm", ["pack", "--pack-destination", destination], {
      cwd: path.join(root, "packages", pkg.dir),
    });
  }
}

/** @param {string} directory */
export function readRelease(directory) {
  const items = packages.map((pkg) => {
    const source = JSON.parse(
      readFileSync(path.join(root, "packages", pkg.dir, "package.json"), "utf8"),
    );
    const name = pkg.name.replace(/^@/, "").replace("/", "-");
    const filename = path.join(directory, name + "-" + source.version + ".tgz");
    if (!existsSync(filename)) throw new Error("Missing tarball: " + filename);
    const manifest = verifyTarball(filename, { name: pkg.name, version: source.version });
    return { ...pkg, version: String(source.version), filename, manifest };
  });
  if (new Set(items.map((i) => i.version)).size !== 1)
    throw new Error("Avrel packages must be released in lockstep with the same version.");
  if (!/^\d+\.\d+\.\d+$/.test(items[0].version) || items[0].version === "0.0.0")
    throw new Error("Refusing to publish non-stable or 0.0.0 version: " + items[0].version);
  return items;
}

export function cleanEnvironment() {
  const env = { ...process.env };
  for (const key of [
    "NODE_AUTH_TOKEN",
    "NPM_TOKEN",
    "NPM_BOOTSTRAP_TOKEN",
    "npm_config__authToken",
  ])
    delete env[key];
  return env;
}

/** @param {string} name */
async function lookup(name) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(registry + encodeURIComponent(name), {
        headers: { accept: "application/json", "cache-control": "no-cache" },
        signal: AbortSignal.timeout(20000),
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error("HTTP " + response.status);
      return /** @type {{versions?: Record<string, unknown>}} */ (await response.json());
    } catch (error) {
      lastError = error;
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
  throw new Error("Could not query npm for " + name + ": " + String(lastError));
}

/** @param {string} version */
function compareVersions(version, otherVersion) {
  const a = version.split("-")[0].split(".").map(Number);
  const b = otherVersion.split("-")[0].split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return (a[i] ?? 0) - (b[i] ?? 0);
  }
  return 0;
}

/**
 * @param {{name: string, version: string}[]} items
 * @param {({versions?: Record<string, unknown>} | null)[]} metadata
 * @param {string} mode
 */
export function planRelease(items, metadata, mode) {
  const missing = items.filter((_, i) => metadata[i] === null).map((i) => i.name);
  const setup =
    "Create the npm organization 'avrel' and run the Release workflow manually with mode 'bootstrap', " +
    "or publish locally as described in docs/RELEASING.md.";
  if (missing.length && (mode === "trusted" || mode === "auto")) {
    if (mode === "auto") {
      console.log(
        "::warning::Avrel has not been bootstrapped on npm: " +
          missing.join(", ") +
          ". Skipping publication. " +
          setup,
      );
      return [];
    }
    throw new Error("npm packages do not exist: " + missing.join(", ") + ". " + setup);
  }
  const plan = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const meta = metadata[i];
    const id = item.name + "@" + item.version;
    if (meta?.versions && Object.hasOwn(meta.versions, item.version)) {
      console.log(id + " is already published; skipping.");
      continue;
    }
    if (mode === "bootstrap" && meta !== null) {
      throw new Error(
        item.name +
          " already exists on npm, but " +
          id +
          " does not. Bootstrap tokens only create new packages; use trusted publishing for later releases.",
      );
    }
    const newer = Object.keys(meta?.versions ?? {}).filter(
      (v) => /^\d+\.\d+\.\d+$/.test(v) && compareVersions(item.version, v) < 0,
    );
    if (newer.length)
      throw new Error(
        id + " is older than an already published version (" + newer.join(", ") + ").",
      );
    plan.push(item);
  }
  return plan;
}

/**
 * Create missing Git tags and GitHub Releases, including after a local manual bootstrap.
 * @param {ReturnType<typeof readRelease>} items
 */
function createGithubReleases(items) {
  const repository = process.env.GITHUB_REPOSITORY;
  const sha = process.env.GITHUB_SHA;
  if (!repository || !sha) throw new Error("GitHub release creation requires GitHub Actions.");
  for (const item of items) {
    const tag = item.name + "@" + item.version;
    const view = spawnSync("gh", ["release", "view", tag, "--repo", repository], {
      cwd: root,
      encoding: "utf8",
    });
    if (view.status === 0) continue;
    if (!/release not found/i.test(view.stderr ?? ""))
      throw new Error("Could not check GitHub release " + tag + ": " + view.stderr);
    const changelog = readFileSync(path.join(root, "packages", item.dir, "CHANGELOG.md"), "utf8");
    const start = changelog.indexOf("## " + item.version + "\n");
    if (start < 0) throw new Error("Missing changelog entry for " + tag);
    const rest = changelog.slice(start + ("## " + item.version + "\n").length);
    const end = rest.search(/^## /m);
    const notes = (end < 0 ? rest : rest.slice(0, end)).trim();
    const existing = spawnSync(
      "git",
      ["ls-remote", "--exit-code", "--tags", "origin", "refs/tags/" + tag],
      { cwd: root, encoding: "utf8" },
    );
    if (existing.status !== 0 && existing.status !== 2)
      throw new Error("Could not check git tag " + tag + ": " + existing.stderr);
    const temp = mkdtempSync(path.join(os.tmpdir(), "avrel-notes-"));
    try {
      const file = path.join(temp, "notes.md");
      writeFileSync(file, notes + "\n");
      run(
        "gh",
        [
          "release",
          "create",
          tag,
          "--repo",
          repository,
          "--title",
          tag,
          "--notes-file",
          file,
          ...(existing.status === 0 ? ["--verify-tag"] : ["--target", sha]),
          "--latest=false",
        ],
        { stdio: "inherit" },
      );
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      mode: { type: "string", default: "pack" },
      out: { type: "string" },
      from: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      "github-releases": { type: "boolean", default: false },
    },
  });
  const mode = values.mode ?? "pack";
  if (!["pack", "local", "bootstrap", "trusted", "auto"].includes(mode))
    throw new Error("Unknown mode: " + mode);
  const dryRun = Boolean(values["dry-run"]);
  const temp = mkdtempSync(path.join(os.tmpdir(), "avrel-release-"));
  try {
    const destination = values.from
      ? path.resolve(values.from)
      : values.out
        ? path.resolve(values.out)
        : path.join(temp, "packages");
    if (!values.from) packAll(destination);
    const items = readRelease(destination);
    for (const item of items)
      console.log(
        "Verified " +
          item.name +
          "@" +
          item.version +
          " (" +
          statSync(item.filename).size +
          " bytes)",
      );
    if (mode === "pack") return;

    if (mode !== "local" && !dryRun) {
      if (
        process.env.GITHUB_ACTIONS !== "true" ||
        process.env.GITHUB_REF !== "refs/heads/main" ||
        process.env.GITHUB_REPOSITORY !== "sooreyaml/avrel"
      )
        throw new Error(mode + " publishing is restricted to main in sooreyaml/avrel.");
    }
    const token = process.env.NPM_BOOTSTRAP_TOKEN;
    if (mode === "bootstrap" && !token && !dryRun)
      throw new Error("Add the NPM_BOOTSTRAP_TOKEN GitHub Actions secret, or publish locally.");
    if (mode === "trusted" && !dryRun && !process.env.ACTIONS_ID_TOKEN_REQUEST_URL)
      throw new Error("Trusted publishing requires GitHub OIDC (id-token: write).");

    const metadata = await Promise.all(items.map((item) => lookup(item.name)));
    const plan = planRelease(items, metadata, mode);
    const env = cleanEnvironment();

    if (mode === "bootstrap") {
      // Use the explicitly supplied token, never a developer's global npm credentials.
      const config = path.join(temp, "npmrc");
      writeFileSync(
        config,
        "registry=" +
          registry +
          "\n" +
          (token ? "//registry.npmjs.org/:_authToken=" + token + "\n" : ""),
        { mode: 0o600 },
      );
      env.NPM_CONFIG_USERCONFIG = config;
      // Keep GitHub OIDC available: npm needs it to generate provenance with the token.
    }
    if (mode === "local") env.NPM_CONFIG_PROVENANCE = "false";

    for (const planned of plan) {
      const item = items.find((i) => i.name === planned.name);
      if (!item) throw new Error("Missing package " + planned.name);
      const args = [
        "publish",
        item.filename,
        "--access",
        "public",
        "--registry",
        registry,
        mode === "local" ? "--provenance=false" : "--provenance=true",
      ];
      if (dryRun) args.push("--dry-run");
      console.log((dryRun ? "Dry run: " : "Publishing ") + item.name + "@" + item.version);
      // Local publishing needs a TTY so npm can prompt for two-factor authentication.
      const result = spawnSync("npm", args, {
        cwd: root,
        env,
        stdio: mode === "local" ? "inherit" : ["ignore", "pipe", "inherit"],
        encoding: "utf8",
      });
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.error) throw result.error;
      if (result.status !== 0)
        throw new Error(
          "Publishing " +
            item.name +
            "@" +
            item.version +
            " failed. Fix the error and rerun; already published versions will be skipped.",
        );
    }
    if (
      !dryRun &&
      values["github-releases"] &&
      (plan.length > 0 || metadata.every((m) => m !== null))
    ) {
      // A dry run must never create tags. On later partial bootstrap failure this is not reached.
      createGithubReleases(items);
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
