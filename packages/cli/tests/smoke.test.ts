import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { main } from "../src/index.js";

describe("avrel CLI smoke", () => {
  it("exits 0", async () => {
    const output: string[] = [];
    expect(await main(["--version"], { log: (message) => output.push(message) })).toBe(0);
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
      version: string;
    };
    expect(output[0]).toContain("avrel " + pkg.version + " (");
  });
});
