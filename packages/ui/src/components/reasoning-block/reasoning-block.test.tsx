import { act, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { event } from "../../../tests/connected-helpers.js";
import { expectAccessible } from "../../../tests/helpers.js";
import { expectThemed, renderConnected } from "../../../tests/phase4-helpers.js";
import { ConnectedReasoningBlock } from "./connected.js";
import { ReasoningBlock } from "./index.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("ReasoningBlock", () => {
  it("shows a live timer, collapses on completion, and exposes disclosure attributes", async () => {
    vi.useFakeTimers();
    const ref = createRef<HTMLElement>();
    const { rerender } = render(
      <ReasoningBlock ref={ref} content="Considering options" isThinking className="custom" />,
    );
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    const trigger = screen.getByRole("button");
    expect(trigger.textContent).toContain("Thinking… 1.2s");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(trigger.getAttribute("aria-controls")!)?.textContent).toBe(
      "Considering options",
    );
    expect(ref.current?.className).toContain("custom");

    rerender(<ReasoningBlock ref={ref} content="Considering options" durationMs={3200} />);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.textContent).toContain("Thought for 3.2s");
    expect(ref.current?.getAttribute("data-state")).toBe("collapsed");
    vi.useRealTimers();
    await expectAccessible();
  });

  it("respects a manual toggle", () => {
    const { rerender } = render(<ReasoningBlock content="Trace" isThinking />);
    const trigger = screen.getByRole("button");
    fireEvent.click(trigger);
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    rerender(<ReasoningBlock content="Trace" durationMs={500} />);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  });

  it("can disable automatic collapsing and renders content as text", () => {
    const { rerender, container } = render(
      <ReasoningBlock
        content={'<img src=x onerror="alert(1)">'}
        isThinking
        autoCollapseOnComplete={false}
      />,
    );
    rerender(
      <ReasoningBlock content={'<img src=x onerror="alert(1)">'} autoCollapseOnComplete={false} />,
    );
    expect(screen.getByRole("button").getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector("img")).toBeNull();
  });

  it.each(["text", "tool"] as const)("collapses connected reasoning when %s arrives", (kind) => {
    const { store } = renderConnected(
      [event("reasoning.delta", 2, { block_id: "r1", delta: "First thought" })],
      <ConnectedReasoningBlock />,
    );
    const trigger = screen.getByRole("button");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    act(() => {
      if (kind === "text") {
        store.applyEvent(event("text.delta", 3, { message_id: "m1", delta: "Answer" }));
      } else {
        store.applyEvent(
          event("tool.call", 3, { call_id: "c1", name: "search", args: {}, status: "running" }),
        );
      }
    });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("preserves connected manual overrides", () => {
    const { store } = renderConnected(
      [event("reasoning.delta", 2, { block_id: "r1", delta: "First thought" })],
      <ConnectedReasoningBlock blockId="r1" />,
    );
    fireEvent.click(screen.getByRole("button"));
    act(() => {
      store.applyEvent(event("text.delta", 3, { message_id: "m1", delta: "Answer" }));
    });
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("button").getAttribute("aria-expanded")).toBe("true");
  });

  it("toggles disclosure via keyboard focus and updates aria-expanded", () => {
    render(<ReasoningBlock content="Step-by-step trace" defaultOpen={false} />);
    const trigger = screen.getByRole("button");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    trigger.focus();
    expect(document.activeElement).toBe(trigger);
    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Step-by-step trace")).toBeDefined();
  });

  it("renders across all themes", async () => {
    await expectThemed(<ReasoningBlock content="Trace" isThinking />, "reasoning-block");
  });
});
