import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { event } from "../../../tests/connected-helpers.js";
import { expectAccessible } from "../../../tests/helpers.js";
import { expectThemed, renderConnected } from "../../../tests/phase4-helpers.js";
import { ConnectedSubagentActivity } from "./connected.js";
import { SubagentActivity, type AvrelSubagentNode } from "./index.js";

const nodes: AvrelSubagentNode[] = [
  { id: "d", name: "Delta", status: "spawned", child_run_id: "rd", parent_run_id: "rc" },
  { id: "c", name: "Gamma", status: "running", child_run_id: "rc", parent_run_id: "rb" },
  { id: "b", name: "Beta", status: "completed", child_run_id: "rb", parent_run_id: "ra" },
  {
    id: "a",
    name: "Alpha",
    status: "running",
    child_run_id: "ra",
    parent_run_id: "root",
    summary: "Researching",
    toolCount: 2,
  },
];

describe("SubagentActivity", () => {
  it("builds a tree from parent runs and caps its depth", async () => {
    render(<SubagentActivity subagents={nodes} />);
    const items = screen.getAllByRole("treeitem");
    expect(items.map((i) => i.getAttribute("data-subagent-id"))).toEqual(["a", "b", "c"]);
    expect(items[2]!.getAttribute("aria-level")).toBe("3");
    expect(screen.getByText("+1 more nested subagent hidden")).toBeDefined();
    expect(screen.getByText("2 tools")).toBeDefined();
    await expectAccessible();
  });

  it("supports arrow, Home, End, and Enter keyboard navigation", () => {
    const onSelect = vi.fn();
    render(<SubagentActivity subagents={nodes} onSelectSubagent={onSelect} />);
    const item = (id: string) =>
      screen.getAllByRole("treeitem").find((el) => el.getAttribute("data-subagent-id") === id)!;
    act(() => item("a").focus());
    fireEvent.keyDown(item("a"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(item("b"));
    fireEvent.keyDown(item("b"), { key: "ArrowLeft" });
    expect(item("b").getAttribute("aria-expanded")).toBe("false");
    expect(screen.getAllByRole("treeitem")).toHaveLength(2);
    fireEvent.keyDown(item("b"), { key: "ArrowRight" });
    expect(item("b").getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(item("b"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(item("c"));
    fireEvent.keyDown(item("c"), { key: "ArrowLeft" });
    expect(document.activeElement).toBe(item("b"));
    fireEvent.keyDown(item("b"), { key: "End" });
    expect(document.activeElement).toBe(item("c"));
    fireEvent.keyDown(item("c"), { key: "Home" });
    expect(document.activeElement).toBe(item("a"));
    fireEvent.keyDown(item("a"), { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith("a");
  });

  it("supports nested input, empty state, and cycles", () => {
    const { rerender } = render(<SubagentActivity key="empty" subagents={[]} />);
    expect(screen.getByText("No subagents yet.")).toBeDefined();
    rerender(
      <SubagentActivity
        key="nested"
        defaultExpandedIds={[]}
        subagents={[
          {
            id: "p",
            name: "Parent",
            status: "failed",
            children: [{ id: "q", name: "Child", status: "completed" }],
          },
        ]}
      />,
    );
    expect(screen.getAllByRole("treeitem")).toHaveLength(1);
    rerender(
      <SubagentActivity
        subagents={[
          { id: "x", name: "X", status: "running", child_run_id: "rx", parent_run_id: "ry" },
          { id: "y", name: "Y", status: "running", child_run_id: "ry", parent_run_id: "rx" },
        ]}
      />,
    );
    expect(screen.getAllByRole("treeitem")).toHaveLength(2);
  });

  it("connects to subagent and child tool events", () => {
    const { store } = renderConnected(
      [
        event("subagent.status", 2, {
          subagent_id: "s1",
          name: "Researcher",
          status: "running",
          child_run_id: "child1",
        }),
        event(
          "subagent.status",
          3,
          {
            subagent_id: "s2",
            name: "Writer",
            status: "spawned",
            child_run_id: "child2",
          },
          { run_id: "child1" },
        ),
      ],
      <ConnectedSubagentActivity />,
    );
    const items = screen.getAllByRole("treeitem");
    expect(items).toHaveLength(2);
    expect(items[1]!.getAttribute("aria-level")).toBe("2");
    act(() => {
      store.applyEvent(
        event(
          "tool.call",
          4,
          { call_id: "t1", name: "search", args: {}, status: "running" },
          { run_id: "child1" },
        ),
      );
    });
    expect(screen.getByText("1 tool")).toBeDefined();
  });

  it("renders across all themes", async () => {
    await expectThemed(<SubagentActivity subagents={nodes} />, "subagent-activity");
  });
});
