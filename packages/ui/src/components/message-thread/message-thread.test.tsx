import { AvrelProvider } from "@avrel/adapters";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { event, setupConnected, startRun } from "../../../tests/connected-helpers.js";
import { expectAccessible, percentile95 } from "../../../tests/helpers.js";
import { ConnectedMessageThread } from "./connected.js";
import { MessageThread, type AvrelMessage } from "./index.js";

const messages = (count: number): AvrelMessage[] =>
  Array.from({ length: count }, (_, i) => ({
    id: "m" + i,
    role: i % 2 === 0 ? "user" : "assistant",
    content: "Message " + i,
    runId: "run_" + Math.floor(i / 2),
    status: "complete",
  }));

function mockScroll(element: HTMLElement, scrollHeight = 2000, clientHeight = 500) {
  let top = 0;
  Object.defineProperties(element, {
    scrollHeight: { configurable: true, get: () => scrollHeight },
    clientHeight: { configurable: true, get: () => clientHeight },
    scrollTop: {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        top = Math.max(0, Math.min(value, scrollHeight - clientHeight));
      },
    },
  });
  return {
    setHeight(value: number) {
      scrollHeight = value;
    },
  };
}

beforeEach(() => {
  // jsdom has no layout; give virtualized viewports realistic dimensions.
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.classList.contains("avrel-message-thread__viewport") ? 500 : 112;
  });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(500);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("MessageThread", () => {
  it("renders an accessible log and forwards its ref to the viewport", async () => {
    const ref = createRef<HTMLDivElement>();
    const { container } = render(<MessageThread ref={ref} messages={messages(2)} />);
    const log = screen.getByRole("log", { name: "Conversation" });
    expect(ref.current).toBe(log);
    expect(log.getAttribute("aria-live")).toBe("polite");
    expect(log.getAttribute("aria-relevant")).toBe("additions");
    expect(container.firstElementChild?.getAttribute("data-avrel-component")).toBe(
      "message-thread",
    );
    await expectAccessible(container);
  });

  it("distinguishes empty, loading, and error states", () => {
    const retry = vi.fn();
    const { rerender } = render(<MessageThread messages={[]} />);
    expect(screen.getByText(/No messages yet/)).toBeDefined();
    rerender(<MessageThread messages={[]} loading />);
    expect(screen.getByText("Loading messages…")).toBeDefined();
    expect(screen.queryByText(/No messages yet/)).toBeNull();
    rerender(<MessageThread messages={[]} error="Could not load messages" onRetry={retry} />);
    expect(screen.getByRole("alert").textContent).toContain("Could not load messages");
    expect(screen.queryByText(/No messages yet/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledOnce();
    rerender(<MessageThread messages={[]} emptyState="Start here" />);
    expect(screen.getByText("Start here")).toBeDefined();
  });

  it("renders custom messages and one accessory per turn", () => {
    render(
      <MessageThread
        messages={messages(4)}
        renderMessage={(m) => <span>Custom {m.id}</span>}
        renderTurnAccessory={(runId) => <span>Accessory {runId}</span>}
      />,
    );
    expect(screen.getByText("Custom m0")).toBeDefined();
    expect(screen.getAllByText("Accessory run_0")).toHaveLength(1);
    expect(screen.getAllByText("Accessory run_1")).toHaveLength(1);
  });

  it("follows new messages, detaches after scrolling up more than 48px, and jumps back", async () => {
    const initial = messages(3);
    const { container, rerender } = render(<MessageThread messages={initial} />);
    const log = screen.getByRole("log");
    const control = mockScroll(log);

    rerender(<MessageThread messages={messages(4)} />);
    expect(log.scrollTop).toBe(1500);

    log.scrollTop = 1460;
    fireEvent.scroll(log);
    expect(screen.queryByRole("button", { name: "Jump to latest" })).toBeNull();

    log.scrollTop = 1400;
    fireEvent.scroll(log);
    const jump = screen.getByRole("button", { name: "Jump to latest" });
    expect(container.firstElementChild?.getAttribute("data-state")).toBe("scrolled-up");

    control.setHeight(2200);
    rerender(<MessageThread messages={messages(5)} isStreaming />);
    expect(log.scrollTop).toBe(1400);

    jump.focus();
    fireEvent.click(jump);
    expect(log.scrollTop).toBe(1700);
    expect(screen.queryByRole("button", { name: "Jump to latest" })).toBeNull();
    expect(document.activeElement).toBe(log);
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
  });

  it("resumes following when the user scrolls back to the bottom", () => {
    const { rerender } = render(<MessageThread messages={messages(2)} />);
    const log = screen.getByRole("log");
    mockScroll(log);
    rerender(<MessageThread messages={messages(3)} />);
    log.scrollTop = 1000;
    fireEvent.scroll(log);
    expect(screen.getByRole("button", { name: "Jump to latest" })).toBeDefined();
    log.scrollTop = 1500;
    fireEvent.scroll(log);
    expect(screen.queryByRole("button", { name: "Jump to latest" })).toBeNull();
  });

  it("virtualizes only above the threshold and supports explicit overrides", () => {
    const { container, rerender } = render(<MessageThread messages={messages(100)} />);
    expect(container.firstElementChild?.getAttribute("data-virtualized")).toBe("false");
    expect(container.querySelectorAll("[data-message-id]")).toHaveLength(100);
    rerender(<MessageThread messages={messages(101)} />);
    expect(container.firstElementChild?.getAttribute("data-virtualized")).toBe("true");
    expect(container.querySelectorAll("[data-message-id]").length).toBeGreaterThan(0);
    expect(container.querySelectorAll("[data-message-id]").length).toBeLessThan(101);
    rerender(<MessageThread messages={messages(101)} virtualize={false} />);
    expect(container.querySelectorAll("[data-message-id]")).toHaveLength(101);
    rerender(<MessageThread messages={messages(5)} virtualizeThreshold={3} />);
    expect(container.firstElementChild?.getAttribute("data-virtualized")).toBe("true");
  });

  it("renders 1,000 messages within a 60fps frame budget", async () => {
    const initial = messages(1000);
    const { container, rerender } = render(<MessageThread messages={initial} isStreaming />);
    const rendered = container.querySelectorAll("[data-message-id]").length;
    expect(rendered).toBeGreaterThan(0);
    expect(rendered).toBeLessThan(60);

    const frames: number[] = [];
    let current = initial;
    for (let frame = 0; frame < 30; frame++) {
      const last = current[current.length - 1]!;
      current = [
        ...current.slice(0, -1),
        { ...last, content: last.content + " token", status: "streaming" },
      ];
      const start = performance.now();
      rerender(<MessageThread messages={current} isStreaming />);
      frames.push(performance.now() - start);
    }
    expect(percentile95(frames)).toBeLessThan(16.6);
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
  });
});

describe("ConnectedMessageThread", () => {
  it("binds messages, citations, errors, and transport status", async () => {
    const { store, transport } = setupConnected([
      startRun(),
      event("citation.add", 2, {
        citation_id: "cit_1",
        message_id: "assistant_1",
        index: 1,
        source_url: "https://example.com",
        title: "Source",
        snippet: "Snippet",
      }),
    ]);
    store.applyEvent(event("text.delta", 3, { message_id: "assistant_1", delta: "Hello [1]" }));
    const reconnect = vi.spyOn(transport, "reconnect");
    render(
      <AvrelProvider store={store} transportInstance={transport} threadId="thread_1">
        <ConnectedMessageThread />
      </AvrelProvider>,
    );
    expect(screen.getByText(/Hello/)).toBeDefined();

    act(() => store.setTransportStatus("reconnecting"));
    expect(screen.getByText("Reconnecting…")).toBeDefined();

    act(() => store.setTransportStatus("error"));
    fireEvent.click(screen.getByRole("button", { name: "Reconnect" }));
    expect(reconnect).toHaveBeenCalledOnce();

    act(() => {
      store.applyEvent(
        event("run.error", 4, { code: "failed", message: "Run failed", recoverable: true }),
      );
    });
    expect(screen.getByRole("alert").textContent).toContain("Run failed");
    await expectAccessible();
  });

  it("suppresses Disconnected banner after graceful post-run.end SSE closure and keeps log keyboard-focusable", () => {
    const { store, transport } = setupConnected([
      event("run.start", 1, { input_message_id: "u1" }),
      event("text.delta", 2, { message_id: "a1", delta: "Done!" }),
      event("run.end", 3, { status: "completed" }),
    ]);
    render(
      <AvrelProvider store={store} transportInstance={transport} threadId="thread_1">
        <ConnectedMessageThread />
      </AvrelProvider>,
    );
    act(() => store.setTransportStatus("closed"));
    expect(screen.queryByText("Disconnected.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Reconnect" })).toBeNull();

    const log = screen.getByRole("log");
    expect(log.getAttribute("tabindex")).toBe("0");
    log.focus();
    expect(document.activeElement).toBe(log);
  });

  it("still displays Disconnected banner when SSE closes unexpectedly mid-run", () => {
    const { store, transport } = setupConnected([
      event("run.start", 1, { input_message_id: "u1" }),
      event("text.delta", 2, { message_id: "a1", delta: "Working..." }),
    ]);
    render(
      <AvrelProvider store={store} transportInstance={transport} threadId="thread_1">
        <ConnectedMessageThread />
      </AvrelProvider>,
    );
    act(() => store.setTransportStatus("closed"));
    expect(screen.getByText("Disconnected.")).toBeDefined();
    expect(screen.getByRole("button", { name: "Reconnect" })).toBeDefined();
  });
});
