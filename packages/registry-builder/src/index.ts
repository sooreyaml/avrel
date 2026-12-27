import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { findDrift, generateRegistry, validateRegistryDirectory, writeRegistry } from "./build.js";

export * from "./build.js";
export * from "./schema.js";
export * from "./transform.js";
export * from "./css.js";

function defaultRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  while (true) {
    if (
      existsSync(path.join(dir, "packages/ui/src/components")) &&
      existsSync(path.join(dir, "pnpm-workspace.yaml"))
    )
      return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return process.cwd();
    dir = parent;
  }
}

export function buildRegistry(root = defaultRoot()): readonly string[] {
  return [...generateRegistry({ root }).keys()];
}

export function main(argv: readonly string[]): number {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      root: { type: "string" },
      out: { type: "string" },
      check: { type: "boolean", default: false },
      validate: { type: "boolean", default: false },
      "registry-url": { type: "string" },
    },
    strict: true,
  });
  const root = path.resolve(values.root ?? defaultRoot());
  const outDir = path.resolve(root, values.out ?? "apps/showcase/public/r");
  if (values.validate) {
    const result = validateRegistryDirectory(outDir);
    console.log(
      `Registry valid: ${result.items} items (${result.components} components) in ${path.relative(root, outDir) || outDir}`,
    );
    return 0;
  }
  const registryUrl = values["registry-url"];
  const output = generateRegistry({ root, ...(registryUrl ? { registryUrl } : {}) });
  if (values.check) {
    const drift = findDrift(outDir, output);
    if (drift.length > 0) {
      console.error(
        `Registry drift detected:\n${drift.map((d) => `  - ${d}`).join("\n")}\nRun pnpm registry:build and commit the generated files.`,
      );
      return 1;
    }
    const result = validateRegistryDirectory(outDir);
    console.log(`Registry up to date: ${result.items} items (${result.components} components)`);
    return 0;
  }
  writeRegistry(outDir, output);
  const result = validateRegistryDirectory(outDir);
  console.log(
    `Generated registry: ${result.items} items (${result.components} components) in ${path.relative(root, outDir) || outDir}`,
  );
  return 0;
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
