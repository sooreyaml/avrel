import { describe, expect, it } from "vitest";

import { buildRegistry } from "../src/index.js";

describe("@avrel/registry-builder smoke", () => {
  it("returns an empty registry before Phase 5", () => {
    expect(buildRegistry()).toEqual([]);
  });
});
