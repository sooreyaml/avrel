import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { exists, readJsonObject } from "./fs.js";

export const PACKAGE_MANAGERS = ["pnpm", "npm", "yarn", "bun"] as const;
export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

export function isPackageManager(value: string): value is PackageManager {
  return (PACKAGE_MANAGERS as readonly string[]).includes(value);
}

export function detectPackageManager(
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
): PackageManager {
  if (exists(cwd, "package.json")) {
    const pkg = readJsonObject(cwd, "package.json");
    if (typeof pkg.packageManager === "string") {
      const name = pkg.packageManager.split("@")[0] ?? "";
      if (isPackageManager(name)) return name;
    }
  }
  let dir = path.resolve(cwd);
  while (true) {
    const locks: Array<[string, PackageManager]> = [
      ["pnpm-lock.yaml", "pnpm"],
      ["yarn.lock", "yarn"],
      ["bun.lock", "bun"],
      ["bun.lockb", "bun"],
      ["package-lock.json", "npm"],
      ["npm-shrinkwrap.json", "npm"],
    ];
    for (const [file, pm] of locks) {
      if (existsSync(path.join(dir, file))) return pm;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  const agent = (env.npm_config_user_agent ?? "").split("/")[0] ?? "";
  if (isPackageManager(agent)) return agent;
  return "npm";
}

export interface ParsedDependency {
  name: string;
  spec: string;
}

export function parseDependency(spec: string): ParsedDependency {
  const match =
    /^((?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*)(?:@([a-zA-Z0-9.*^~<>=|+ _-]+))?$/.exec(
      spec,
    );
  if (!match || !match[1])
    throw new Error(`Invalid or unsafe npm dependency: ${JSON.stringify(spec)}`);
  return { name: match[1], spec };
}

export function installCommand(
  pm: PackageManager,
  dependencies: readonly string[],
  dev = false,
): { command: string; args: string[] } {
  for (const dep of dependencies) parseDependency(dep);
  switch (pm) {
    case "npm":
      return {
        command: "npm",
        args: ["install", ...(dev ? ["--save-dev"] : ["--save"]), ...dependencies],
      };
    case "pnpm":
      return { command: "pnpm", args: ["add", ...(dev ? ["--save-dev"] : []), ...dependencies] };
    case "yarn":
      return { command: "yarn", args: ["add", ...(dev ? ["--dev"] : []), ...dependencies] };
    case "bun":
      return { command: "bun", args: ["add", ...(dev ? ["--dev"] : []), ...dependencies] };
    default: {
      const exhaustive: never = pm;
      throw new Error(`Unsupported package manager: ${String(exhaustive)}`);
    }
  }
}

export function declaredDependencies(cwd: string): Record<string, string> {
  if (!exists(cwd, "package.json")) return {};
  const pkg = readJsonObject(cwd, "package.json");
  const out: Record<string, string> = {};
  for (const field of [
    "dependencies",
    "devDependencies",
    "peerDependencies",
    "optionalDependencies",
  ]) {
    const value = pkg[field];
    if (value && typeof value === "object" && !Array.isArray(value)) {
      for (const [name, version] of Object.entries(value)) {
        if (typeof version === "string") out[name] = version;
      }
    }
  }
  return out;
}

export function missingDependencies(cwd: string, dependencies: readonly string[]): string[] {
  const declared = declaredDependencies(cwd);
  const seen = new Map<string, string>();
  for (const dep of dependencies) {
    const parsed = parseDependency(dep);
    if (Object.hasOwn(declared, parsed.name)) continue;
    const previous = seen.get(parsed.name);
    if (previous !== undefined && previous !== dep)
      throw new Error(`Conflicting dependency versions: ${previous} and ${dep}`);
    seen.set(parsed.name, dep);
  }
  return [...seen.values()].sort();
}

export type Installer = (
  pm: PackageManager,
  dependencies: readonly string[],
  options: { cwd: string; dev: boolean },
) => void | Promise<void>;

export const runInstaller: Installer = (pm, dependencies, { cwd, dev }) => {
  const { command, args } = installCommand(pm, dependencies, dev);
  const result = spawnSync(command, args, {
    cwd,
    stdio: ["ignore", 2, 2],
    shell: process.platform === "win32",
  });
  if (result.error) throw new Error(`Failed to run ${command}: ${result.error.message}`);
  if (result.status !== 0)
    throw new Error(
      `${command} ${args.join(" ")} failed with exit code ${result.status ?? "unknown"}`,
    );
};
