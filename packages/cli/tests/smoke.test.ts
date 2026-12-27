import { describe, expect, it } from "vitest";

import { main } from "../src/index.js";

describe("avrel CLI smoke", () => {
  it("exits 0", () => {
    expect(main(["--version"])).toBe(0);
  });
});
