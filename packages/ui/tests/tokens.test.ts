import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// @ts-expect-error -- plain JavaScript build script without declarations
import * as contrast from "../scripts/check-contrast.mjs";

describe("design tokens", () => {
  it("meets WCAG contrast requirements in all six preset/mode combinations", () => {
    const results = contrast.checkContrast() as Array<{
      preset: string;
      mode: string;
      failures: unknown[];
    }>;
    expect(results).toHaveLength(6);
    for (const result of results) {
      expect(result.failures, result.preset + "/" + result.mode).toEqual([]);
    }
  });

  it("keeps raw palette colors inside src/themes", () => {
    expect(contrast.findRawColors()).toEqual([]);
  });

  it("defines distinct preset geometry", () => {
    const read = (name: string) =>
      readFileSync(resolve(__dirname, "../src/themes/" + name + ".css"), "utf8");
    expect(read("minimal")).toContain("--avrel-radius-md: 0.5rem");
    expect(read("studio")).toContain("--avrel-radius-md: 0.75rem");
    expect(read("terminal")).toContain("--avrel-radius-md: 0px");
  });
});
