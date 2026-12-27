import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");
const builder = path.join(root, "packages/registry-builder/dist/index.js");
const target = path.resolve(here, "../dist/registry");
if (!existsSync(builder)) {
  console.error("Cannot bundle CLI registry: build @avrel/registry-builder first.");
  process.exit(1);
}
// Generate directly from UI source so the bundled registry cannot be stale.
const { generateRegistry, writeRegistry, validateRegistryDirectory } = await import(
  pathToFileURL(builder).href
);
const output = generateRegistry({ root });
rmSync(target, { recursive: true, force: true });
writeRegistry(target, output);
validateRegistryDirectory(target);
