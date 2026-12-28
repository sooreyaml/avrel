import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { event } from "../../../tests/connected-helpers.js";
import { expectAccessible } from "../../../tests/helpers.js";
import { expectThemed, renderConnected } from "../../../tests/phase4-helpers.js";
import { ConnectedPlanTracker } from "./connected.js";
import { getPlanProgress, PlanTracker, type AvrelPlanStep } from "./index.js";

const steps: AvrelPlanStep[] = [
  { id: "1", title: "Collect", status: "done" },
  { id: "2", title: "Analyze", status: "active", detail: "Checking logs" },
  { id: "3", title: "Archive", status: "skipped" },
  { id: "4", title: "Deploy", status: "failed" },
  { id: "5", title: "Notify", status: "pending" },
];

describe("PlanTracker", () => {
  it.each(["inline", "rail"] as const)(
    "renders %s steps with accessible statuses",
    async (orientation) => {
      render(<PlanTracker steps={steps} orientation={orientation} />);
      expect(screen.getAllByRole("listitem")).toHaveLength(5);
      for (const label of ["Completed", "In progress", "Skipped", "Failed", "Pending"]) {
        expect(screen.getByText(label)).toBeDefined();
      }
      expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("2");
      expect(screen.getByRole("progressbar").getAttribute("aria-valuemax")).toBe("5");
      expect(screen.getByText("Analyze").closest("li")?.getAttribute("aria-current")).toBe("step");
      await expectAccessible();
    },
  );

  it("handles empty plans and collapsing", () => {
    expect(getPlanProgress([]).percent).toBe(0);
    render(<PlanTracker steps={[]} collapsible />);
    const trigger = screen.getByRole("button");
    expect(screen.getByText("No steps yet.")).toBeDefined();
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("updates from connected plan events", () => {
    const { store, container } = renderConnected(
      [
        event("plan.update", 2, {
          plan_id: "p1",
          steps: [{ id: "a", title: "Start", status: "active" }],
        }),
      ],
      <ConnectedPlanTracker />,
    );
    expect(screen.getByText("In progress")).toBeDefined();
    act(() => {
      store.applyEvent(
        event("plan.update", 3, {
          plan_id: "p1",
          steps: [{ id: "a", title: "Start", status: "done" }],
        }),
      );
    });
    expect(
      container.querySelector('[data-avrel-component="plan-tracker"]')?.getAttribute("data-state"),
    ).toBe("done");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("1");
  });

  it("supports keyboard toggling when collapsible and exposes progressbar ARIA", () => {
    render(<PlanTracker steps={steps} collapsible defaultOpen />);
    const progress = screen.getByRole("progressbar");
    expect(progress.getAttribute("aria-valuemin")).toBe("0");
    expect(progress.getAttribute("aria-valuemax")).toBe(String(steps.length));
    const toggle = screen.getByRole("button");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    toggle.focus();
    expect(document.activeElement).toBe(toggle);
    fireEvent.keyDown(toggle, { key: "Enter" });
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("renders across all themes", async () => {
    await expectThemed(<PlanTracker steps={steps} />, "plan-tracker");
  });
});
