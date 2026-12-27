import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");

describe("Storybook coverage", () => {
  it("has a story file for every UI component", () => {
    const components = readdirSync(path.join(root, "packages/ui/src/components"), {
      withFileTypes: true,
    })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    const stories = readdirSync(path.join(here, "../stories"))
      .filter((name) => name.endsWith(".stories.tsx"))
      .map((name) => name.replace(".stories.tsx", ""));
    const documented = components;
    expect(documented).toHaveLength(16);
    for (const component of documented) expect(stories).toContain(component);
    for (const story of documented) {
      const source = readFileSync(path.join(here, "../stories", story + ".stories.tsx"), "utf8");
      expect(source).toMatch(/export const \w+/);
    }
  });
});
