import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ApprovalCard } from "../src/index.js";

describe("@avrel/ui smoke (jsdom)", () => {
  it("renders the approval card", () => {
    render(
      <ApprovalCard
        request={{ tool_name: "search", args: {} }}
        onApprove={() => {}}
        onDeny={() => {}}
      />,
    );
    expect(screen.getByRole("region", { name: "Tool approval required" })).toBeDefined();
  });

  it("runs in a DOM environment", () => {
    expect(typeof document).toBe("object");
  });
});
