#!/usr/bin/env node
// AVR-041: switch the workspace test dependencies to a React major version.
// Intended for CI; restore package.json files and pnpm-lock.yaml afterwards when run locally.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const major = process.argv[2];
const versions = {
  18: {
    react: "18.3.1",
    "react-dom": "18.3.1",
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
  },
};
if (major !== "18" && major !== "19") {
  console.error("Usage: node scripts/set-react-version.mjs <18|19> [--verify-only]");
  process.exit(1);
}
const folders = ["packages/adapters", "packages/ui"];
if (!process.argv.includes("--verify-only")) {
  if (major === "19") {
    execFileSync("pnpm", ["install", "--frozen-lockfile"], { cwd: root, stdio: "inherit" });
  } else {
    for (const folder of folders) {
      const file = path.join(root, folder, "package.json");
      const pkg = JSON.parse(readFileSync(file, "utf8"));
      Object.assign(pkg.devDependencies, versions[18]);
      writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
    }
    // Force every transitive test dependency onto the same React copy.
    const workspace = path.join(root, "pnpm-workspace.yaml");
    const current = readFileSync(workspace, "utf8");
    if (/^overrides:/m.test(current))
      throw new Error("pnpm-workspace.yaml already defines overrides");
    const overrides = Object.entries(versions[18])
      .map(([name, version]) => "  " + JSON.stringify(name) + ": " + JSON.stringify(version))
      .join("\n");
    writeFileSync(workspace, current.trimEnd() + "\n\noverrides:\n" + overrides + "\n");
    execFileSync("pnpm", ["install", "--no-frozen-lockfile", "--strict-peer-dependencies"], {
      cwd: root,
      stdio: "inherit",
    });
  }
}
function installedPackage(folder, name) {
  const direct = path.join(root, folder, "node_modules", name, "package.json");
  if (existsSync(direct) || name !== "@types/react-dom") return direct;
  // pnpm links only direct dependencies. Find the transitive React DOM types
  // used by the testing library or React DOM installed for this package.
  for (const parent of ["@testing-library/react", "react-dom"]) {
    const parentDir = path.join(root, folder, "node_modules", parent);
    if (!existsSync(parentDir)) continue;
    let dir = realpathSync(parentDir);
    while (dir !== path.dirname(dir)) {
      const candidate =
        path.basename(dir) === "node_modules"
          ? path.join(dir, name, "package.json")
          : path.join(dir, "node_modules", name, "package.json");
      if (existsSync(candidate)) return candidate;
      if (dir === root) break;
      dir = path.dirname(dir);
    }
  }
  return direct;
}

for (const folder of folders) {
  for (const name of ["react", "react-dom", "@types/react", "@types/react-dom"]) {
    const pkg = JSON.parse(readFileSync(installedPackage(folder, name), "utf8"));
    if (!String(pkg.version).startsWith(major + ".")) {
      console.error(folder + ": expected " + name + " " + major + ", found " + pkg.version);
      process.exit(1);
    }
    console.log(folder + ": " + name + "@" + pkg.version);
  }
}
