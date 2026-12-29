#!/usr/bin/env node
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { AVREL_PROTOCOL_VERSION } from "@avrel/protocol";
import { Command, CommanderError } from "commander";
import { add } from "./commands/add.js";
import { diff } from "./commands/diff.js";
import { init } from "./commands/init.js";
import { list } from "./commands/list.js";
import { createContext, type CommonOptions, type Context } from "./context.js";

const { version: cliVersion } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { version: string };

export async function main(
  argv: readonly string[],
  overrides: Partial<Context> = {},
): Promise<number> {
  const program = new Command();
  let result = 0;
  let context: Context | undefined;
  const getContext = (options: CommonOptions): Context => {
    context = createContext(path.resolve(options.cwd ?? overrides.cwd ?? process.cwd()), overrides);
    return context;
  };

  program
    .name("avrel")
    .description("Add Avrel agentic UI components to your React application")
    .version("avrel " + cliVersion + " (protocol v" + AVREL_PROTOCOL_VERSION + ")", "-v, --version")
    .exitOverride()
    .showHelpAfterError(false);

  program.configureOutput({
    writeOut: (text) => {
      if (overrides.log) overrides.log(text.trimEnd());
      else process.stdout.write(text);
    },
    writeErr: (text) => {
      if (overrides.error) overrides.error(text.trimEnd());
      else process.stderr.write(text);
    },
  });

  const common = (command: Command): Command =>
    command
      .option("-c, --cwd <directory>", "Project directory (defaults to the current directory)")
      .option("--registry-url <location>", "Registry URL, directory, or registry JSON file")
      .option("-r, --registry <location>", "Alias for --registry-url");

  const writable = (command: Command): Command =>
    common(command)
      .option("-y, --yes", "Use defaults and never prompt", false)
      .option("--skip-install", "Do not install npm dependencies", false)
      .option(
        "--dry-run",
        "Show planned changes without writing files or installing dependencies",
        false,
      )
      .option("-o, --overwrite", "Overwrite conflicting files", false);

  writable(program.command("init"))
    .description("Initialize Avrel in a Next.js or Vite project")
    .option("-t, --theme <theme>", "Theme preset: minimal, studio, or terminal")
    .option("--components-dir <path>", "Directory for Avrel components")
    .option("--utils-path <path>", "Path for the cn utility module")
    .option("--css <path>", "Global stylesheet path")
    .option("--package-manager <name>", "Package manager: pnpm, npm, yarn, or bun")
    .option("--with-adapters", "Install @avrel/protocol and @avrel/adapters")
    .action(async (options: CommonOptions) => {
      result = await init(getContext(options), options);
    });

  writable(program.command("add"))
    .description("Add components and their transitive dependencies")
    .argument("[components...]", "Component names or registry item URLs")
    .option("--all", "Add all 16 components", false)
    .option("--connected", "Also add connected wrappers that use @avrel/adapters", false)
    .option("--skip-conflicts", "Keep conflicting local files and continue", false)
    .action(async (components: string[], options: CommonOptions) => {
      result = await add(getContext(options), components, options);
    });

  common(program.command("list"))
    .description("List components grouped by layer")
    .option("--json", "Print JSON", false)
    .action(async (options: CommonOptions) => {
      result = await list(getContext(options), options);
    });

  common(program.command("diff"))
    .description("Show a unified diff between installed files and the upstream registry")
    .argument("[components...]", "Components to compare (defaults to all installed items)")
    .option("--json", "Print JSON", false)
    .option("--exit-code", "Exit with code 1 when differences exist", false)
    .action(async (components: string[], options: CommonOptions) => {
      result = await diff(getContext(options), components, options);
    });

  try {
    if (argv.length === 0) {
      program.outputHelp();
      return 0;
    }
    if (argv.length === 1 && (argv[0] === "--version" || argv[0] === "-v")) {
      (overrides.log ?? console.log)(
        "avrel " + cliVersion + " (protocol v" + AVREL_PROTOCOL_VERSION + ")",
      );
      return 0;
    }
    await program.parseAsync([...argv], { from: "user" });
    return result;
  } catch (error) {
    if (error instanceof CommanderError) return error.exitCode;
    (overrides.error ?? console.error)(
      "avrel: " + (error instanceof Error ? error.message : String(error)),
    );
    return 1;
  }
}

function isEntrypoint(): boolean {
  const arg = process.argv[1];
  if (!arg) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(arg)).href;
  } catch {
    return false;
  }
}

if (isEntrypoint()) {
  void main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
