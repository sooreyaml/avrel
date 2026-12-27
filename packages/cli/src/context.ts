import prompts from "prompts";
import type { PlannedWrite } from "./config.js";
import { writeText, safePath } from "./fs.js";
import { missingDependencies, runInstaller, type Installer, type PackageManager } from "./pm.js";
import { RegistryClient, resolveRegistryLocation } from "./registry.js";

export interface CommonOptions {
  cwd?: string;
  yes?: boolean;
  registryUrl?: string;
  registry?: string;
  skipInstall?: boolean;
  dryRun?: boolean;
  overwrite?: boolean;
  skipConflicts?: boolean;
  json?: boolean;
  theme?: string;
  componentsDir?: string;
  utilsPath?: string;
  css?: string;
  packageManager?: string;
  withAdapters?: boolean;
  all?: boolean;
  connected?: boolean;
  exitCode?: boolean;
}

export interface Context {
  cwd: string;
  env: NodeJS.ProcessEnv;
  interactive: boolean;
  log: (message: string) => void;
  error: (message: string) => void;
  install: Installer;
  fetch: typeof fetch;
  select: (message: string, choices: readonly string[], initial: string) => Promise<string>;
  confirm: (message: string, initial?: boolean) => Promise<boolean>;
}

export function createContext(cwd: string, overrides: Partial<Context> = {}): Context {
  const env = overrides.env ?? process.env;
  return {
    cwd,
    env,
    interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY && !env.CI),
    log: (message) => console.log(message),
    error: (message) => console.error(message),
    install: runInstaller,
    fetch: globalThis.fetch,
    select: async (message, choices, initial) => {
      const answer = await prompts(
        {
          type: "select",
          name: "value",
          message,
          choices: choices.map((value) => ({ title: value, value })),
          initial: Math.max(0, choices.indexOf(initial)),
        },
        {
          onCancel: () => {
            throw new Error("Cancelled");
          },
        },
      );
      return String(answer.value);
    },
    confirm: async (message, initial = false) => {
      const answer = await prompts(
        { type: "confirm", name: "value", message, initial },
        {
          onCancel: () => {
            throw new Error("Cancelled");
          },
        },
      );
      return Boolean(answer.value);
    },
    ...overrides,
  };
}

export function registryOption(options: CommonOptions): string | undefined {
  if (options.registryUrl !== undefined && options.registry !== undefined)
    throw new Error("Use either --registry-url or --registry, not both");
  return options.registryUrl ?? options.registry;
}

export function clientFor(ctx: Context, options: CommonOptions, saved?: string): RegistryClient {
  return new RegistryClient(
    resolveRegistryLocation(ctx.cwd, registryOption(options), saved, ctx.env),
    ctx.fetch,
  );
}

export function canPrompt(ctx: Context, options: CommonOptions): boolean {
  return ctx.interactive && !options.yes;
}

export function commitWrites(cwd: string, writes: readonly PlannedWrite[]): void {
  const unique = new Map<string, string>();
  for (const write of writes) {
    safePath(cwd, write.path);
    const previous = unique.get(write.path);
    if (previous !== undefined && previous !== write.content)
      throw new Error("Conflicting planned writes to " + write.path);
    unique.set(write.path, write.content);
  }
  for (const [file, content] of unique) writeText(cwd, file, content);
}

export async function installDependencies(
  ctx: Context,
  pm: PackageManager,
  dependencies: readonly string[],
  devDependencies: readonly string[],
  options: CommonOptions,
): Promise<void> {
  const runtime = missingDependencies(ctx.cwd, dependencies);
  const runtimeNames = new Set(runtime);
  const development = missingDependencies(ctx.cwd, devDependencies).filter(
    (d) => !runtimeNames.has(d),
  );
  for (const [deps, dev] of [
    [runtime, false],
    [development, true],
  ] as const) {
    if (deps.length === 0) continue;
    if (options.skipInstall || options.dryRun) {
      ctx.log(
        (options.dryRun ? "Would install" : "Skipped installing") +
          (dev ? " dev dependencies: " : " dependencies: ") +
          deps.join(", "),
      );
      continue;
    }
    ctx.log(
      "Installing " +
        (dev ? "dev dependencies" : "dependencies") +
        " with " +
        pm +
        ": " +
        deps.join(", "),
    );
    await ctx.install(pm, deps, { cwd: ctx.cwd, dev });
  }
}
