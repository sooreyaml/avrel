import { describe, expect, it } from "vitest";

import { showcaseProtocolVersion } from "../src/index.js";

describe("showcase smoke", () => {
  it("targets protocol version 1", () => {
    expect(showcaseProtocolVersion).toBe(1);
  });
});
