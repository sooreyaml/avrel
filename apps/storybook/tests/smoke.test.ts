import { describe, expect, it } from "vitest";

import { storybookReady } from "../stories/placeholder.js";

describe("storybook smoke", () => {
  it("is scaffolded", () => {
    expect(storybookReady).toBe(false);
  });
});
