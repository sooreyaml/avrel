import { describe, expect, it } from "vitest";

import { main } from "../src/index.js";

describe("avrel CLI smoke", () => {
  it("exits 0", async () => {
    const output: string[] = [];
    expect(await main(["--version"], { log: (message) => output.push(message) })).toBe(0);
    expect(output[0]).toContain("avrel 0.0.0");
  });
});
