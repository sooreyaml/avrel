import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

describe("workspace test scripts", () => {
  it("runs each workspace's tests once instead of repeating every Node test in parallel", () => {
    const checked: string[] = [];
    for (const group of ["packages", "apps"]) {
      for (const name of readdirSync(path.join(root, group))) {
        const dir = group + "/" + name;
        const manifest = path.join(root, dir, "package.json");
        if (!existsSync(manifest)) continue;
        const scripts = (
          JSON.parse(readFileSync(manifest, "utf8")) as {
            scripts?: Record<string, string>;
          }
        ).scripts;
        const test = scripts?.["test"];
        if (!test?.includes("vitest")) continue;
        checked.push(dir);
        const args = test.split(/\s+/);
        if (dir === "packages/ui") {
          expect(args).toContain("ui");
        } else {
          expect(args, dir + " must only run its own tests").toContain(dir + "/");
        }
      }
    }
    expect(checked.sort()).toEqual([
      "apps/showcase",
      "apps/storybook",
      "packages/adapters",
      "packages/cli",
      "packages/protocol",
      "packages/registry-builder",
      "packages/ui",
    ]);
  });
});
