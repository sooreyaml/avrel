import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ApprovalCard } from "../src/index.js";

describe("@avrel/ui smoke (jsdom)", () => {
  it("renders the approval card placeholder", () => {
    render(<ApprovalCard title="Approve tool call" />);
    expect(screen.getByRole("region", { name: "Approve tool call" })).toBeDefined();
  });

  it("runs in a DOM environment", () => {
    expect(typeof document).toBe("object");
  });
});
