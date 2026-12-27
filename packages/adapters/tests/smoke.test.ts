import { describe, expect, it } from "vitest";

import { ADAPTER_PROTOCOL_VERSION } from "../src/index.js";

describe("@avrel/adapters smoke", () => {
  it("speaks protocol version 1", () => {
    expect(ADAPTER_PROTOCOL_VERSION).toBe(1);
  });
});
