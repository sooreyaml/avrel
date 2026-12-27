import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { event } from "../../../tests/connected-helpers.js";
import { expectAccessible } from "../../../tests/helpers.js";
import { expectThemed, renderConnected } from "../../../tests/phase4-helpers.js";
import { ConnectedToolCallCard } from "./connected.js";
import { ToolCallCard, type AvrelToolCall } from "./index.js";
import { redactJson, redactPartialJson } from "./json-tree.js";

describe("ToolCallCard", () => {
  it.each([
    ["pending", "Pending"],
    ["running", "Running"],
    ["done", "Done"],
    ["error", "Error"],
  ] as const)("renders the %s state", async (status, label) => {
    const { container } = render(
      <ToolCallCard
        call={{
          name: "search",
          status,
          args: { q: "avrel" },
          duration_ms: status === "done" ? 240 : null,
          output: status === "error" ? "Permission denied" : undefined,
        }}
      />,
    );
    expect(container.firstElementChild?.getAttribute("data-state")).toBe(status);
    expect(screen.getByRole("button", { name: "search, " + label.toLowerCase() })).toBeDefined();
    if (status === "done") expect(screen.getByText("240ms")).toBeDefined();
    if (status === "error") expect(screen.getByRole("alert").textContent).toBe("Permission denied");
    await expectAccessible();
  });

  it("redacts nested keys case-insensitively in view, copy, and output slots", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const renderOutput = vi.fn((call: AvrelToolCall) => <span>{JSON.stringify(call.output)}</span>);
    const args = { user: "ada", nested: [{ API_KEY: "secret-one", Password: "secret-two" }] };
    render(
      <ToolCallCard
        defaultExpanded
        redactKeys={["api_key", "password"]}
        call={{ name: "login", status: "done", args, output: { password: "secret-three" } }}
        renderOutput={renderOutput}
      />,
    );
    expect(document.body.textContent).not.toContain("secret-");
    for (const button of document.querySelectorAll<HTMLButtonElement>(
      '.avrel-json-tree__toggle[aria-expanded="false"]',
    )) {
      fireEvent.click(button);
    }
    expect(screen.getAllByText("[REDACTED]").length).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: "Copy JSON" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    expect(writeText.mock.calls[0]![0]).toContain("[REDACTED]");
    expect(writeText.mock.calls[0]![0]).not.toContain("secret-");
    expect(args.nested[0]!.API_KEY).toBe("secret-one");
  });

  it("handles partial and malformed JSON without leaking sensitive values", () => {
    const { rerender } = render(
      <ToolCallCard
        defaultExpanded
        redactKeys={["token"]}
        call={{
          name: "fetch",
          status: "pending",
          args: '{"query":"x","TOKEN":{"value":"hidden',
        }}
      />,
    );
    expect(screen.getByText("Receiving partial content…")).toBeDefined();
    expect(document.body.textContent).not.toContain("hidden");
    rerender(
      <ToolCallCard defaultExpanded call={{ name: "fetch", status: "done", args: "{broken" }} />,
    );
    expect(screen.getByText("{broken")).toBeDefined();
  });

  it("supports keyboard expansion of nested JSON", () => {
    render(
      <ToolCallCard
        defaultExpanded
        call={{ name: "read", status: "done", args: { a: { b: { c: 1 } } } }}
      />,
    );
    const group = screen.getByRole("group", { name: "read arguments" });
    const toggles = group.querySelectorAll("button");
    const nested = toggles[1]!;
    expect(nested.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(nested, { key: "ArrowLeft" });
    expect(nested.getAttribute("aria-expanded")).toBe("false");
    fireEvent.keyDown(nested, { key: "ArrowRight" });
    expect(nested.getAttribute("aria-expanded")).toBe("true");
  });

  it("handles cycles and prototype keys safely", () => {
    const cyclic: Record<string, unknown> = JSON.parse('{"__proto__":{"polluted":true}}');
    cyclic.self = cyclic;
    const result = redactJson(cyclic) as Record<string, unknown>;
    expect(result.self).toBe("[Circular]");
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(redactPartialJson(JSON.stringify({ password: 'a"b', ok: 1 }), ["password"])).toBe(
      '{"password":"[REDACTED]","ok":1}',
    );
  });

  it("redacts JSON errors before passing them to custom output", () => {
    const renderOutput = vi.fn((call: AvrelToolCall) => <span>{call.error}</span>);
    render(
      <ToolCallCard
        defaultExpanded
        redactKeys={["token"]}
        call={{ name: "login", status: "error", error: '{"token":"private-value"}' }}
        renderOutput={renderOutput}
      />,
    );
    expect(renderOutput).toHaveBeenCalled();
    expect(document.body.textContent).not.toContain("private-value");
    expect(document.body.textContent).toContain("[REDACTED]");
  });

  it("renders untrusted output as text", () => {
    const { container } = render(
      <ToolCallCard
        defaultExpanded
        call={{ name: "x", status: "done", output: "<script>alert(1)</script>" }}
      />,
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).toContain("<script>alert(1)</script>");
  });

  it("connects to tool call lifecycle events", () => {
    const { store } = renderConnected(
      [event("tool.call", 2, { call_id: "c1", name: "lookup", args: '{"q":', status: "pending" })],
      <ConnectedToolCallCard callId="c1" defaultExpanded />,
    );
    expect(screen.getByText("Receiving partial content…")).toBeDefined();
    act(() => {
      store.applyEvent(
        event("tool.call", 3, {
          call_id: "c1",
          name: "lookup",
          args: { q: "x" },
          status: "running",
        }),
      );
      store.applyEvent(
        event("tool.result", 4, {
          call_id: "c1",
          output: { found: true },
          is_error: false,
          duration_ms: 1500,
        }),
      );
    });
    expect(screen.getByRole("button", { name: "lookup, done" })).toBeDefined();
    expect(screen.getByText("1.5s")).toBeDefined();
  });

  it("renders across all themes", async () => {
    await expectThemed(
      <ToolCallCard defaultExpanded call={{ name: "search", status: "done", args: { a: 1 } }} />,
      "tool-call-card",
    );
  });
});
