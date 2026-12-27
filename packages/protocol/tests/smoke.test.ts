import { describe, expect, it } from "vitest";

import { AVREL_PROTOCOL_VERSION } from "../src/index.js";

describe("@avrel/protocol smoke", () => {
  it("exposes protocol version 1", () => {
    expect(AVREL_PROTOCOL_VERSION).toBe(1);
  });
});
