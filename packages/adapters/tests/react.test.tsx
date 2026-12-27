// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { createElement, StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AvrelProvider } from "../src/react/context.js";
import {
  useAvrelArtifacts,
  useAvrelCitations,
  useAvrelHitl,
  useAvrelMessages,
  useAvrelPlan,
  useAvrelReasoning,
  useAvrelRun,
  useAvrelSubagents,
  useAvrelTools,
  useAvrelTransportStatus,
} from "../src/react/selectors.js";
import { useAvrelAgent, type UseAvrelAgentResult } from "../src/react/useAvrelAgent.js";
import { createAvrelStore } from "../src/store/store.js";
import { createReplayTransport, parseJsonlEvents } from "../src/testing/index.js";
import type { AvrelTransport, HitlSubmitResult } from "../src/transports/types.js";
import { AvrelHttpError } from "../src/transports/types.js";
import { ev, loadFixture } from "./helpers.js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

afterEach(cleanup);

function fakeTransport(
  overrides: Partial<AvrelTransport> = {},
): AvrelTransport & { emit: (e: ReturnType<typeof ev>) => void } {
  let handlers: Parameters<AvrelTransport["connect"]>[0] | null = null;
  return {
    kind: "sse",
    connect: (h) => {
      handlers = h;
    },
    createRun: vi.fn(async (p) => ({ runId: "run_test", threadId: p.thread_id })),
    submitHitl: vi.fn(async (): Promise<HitlSubmitResult> => ({
      status: 200,
      conflict: false,
      body: null,
    })),
    cancelRun: vi.fn(async () => undefined),
    steerRun: vi.fn(async () => undefined),
    reconnect: vi.fn(),
    close: vi.fn(),
    getStatus: () => "open",
    getLastEventId: () => null,
    emit: (e) => handlers?.onEvent(e),
    status: (s: "open" | "degraded") => handlers?.onStatusChange?.(s),
    fail: () => handlers?.onError?.({ message: "boom" }),
    ...overrides,
  } as AvrelTransport & { emit: (e: ReturnType<typeof ev>) => void };
}

describe("replay transport", () => {
  it("replays fixtures step by step deterministically", async () => {
    const text = readFileSync(resolve(__dirname, "../../../fixtures/pr-code-review.jsonl"), "utf8");
    expect(parseJsonlEvents(text)).toHaveLength(33);
    const replay = createReplayTransport(text, { speed: "step" });
    const store = createAvrelStore();
    replay.connect({ onEvent: (e) => store.applyEvent(e) });
    expect(replay.position).toBe(0);
    while (replay.step()) {
      // step through
    }
    expect(replay.position).toBe(33);
    expect(replay.length).toBe(33);
    expect(store.getSnapshot().runs["run_pr_review_001"]?.status).toBe("completed");
    expect(replay.step()).toBe(false);
    await replay.finished();
    const run = await replay.createRun({ thread_id: "t", message: { id: "m", content: "x" } });
    expect(run.runId).toBe("run_pr_review_001");
    await replay.submitHitl("h", { decision: "approved" });
    await replay.cancelRun("r", "why");
    await replay.steerRun("r", "go");
    expect(replay.actions.map((a) => a["type"])).toEqual([
      "run.create",
      "hitl.submit",
      "run.cancel",
      "run.steer",
    ]);
    replay.restart();
    replay.pause();
    replay.play();
    replay.reconnect();
    replay.close();
  });

  it("plays with timers scaled by speed and loops", async () => {
    vi.useFakeTimers();
    const events = loadFixture("incident-triage-form");
    const replay = createReplayTransport(events, { speed: 1000, loop: true });
    const seen: number[] = [];
    replay.connect({ onEvent: (e) => seen.push(e.seq), onStatusChange: () => undefined });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(seen.length).toBeGreaterThan(events.length);
    replay.close();
    const empty = createReplayTransport([]);
    empty.connect({ onEvent: () => undefined });
    await vi.advanceTimersByTimeAsync(1);
    await empty.finished();
    vi.useRealTimers();
  });
});

describe("React hooks", () => {
  it("useAvrelAgent exposes state/actions and optimistic HITL flows", async () => {
    const store = createAvrelStore();
    const transport = fakeTransport();
    let agent!: UseAvrelAgentResult;
    function Probe() {
      agent = useAvrelAgent();
      return createElement("div", null, agent.status);
    }
    render(
      createElement(
        AvrelProvider,
        { store, transportInstance: transport, threadId: "thread_test" },
        createElement(Probe),
      ),
    );
    expect(agent.status).toBe("idle");
    let runId: string | null = null;
    await act(async () => {
      runId = await agent.sendMessage("hello");
    });
    expect(runId).toBe("run_test");
    expect(
      store.getSnapshot().messages[Object.keys(store.getSnapshot().messages)[0] ?? ""]?.content,
    ).toBe("hello");

    act(() => {
      transport.emit(ev("run.start", 1, { input_message_id: "m" }));
      transport.emit(ev("hitl.approval_request", 2, { request_id: "h", tool_name: "t", args: {} }));
    });
    expect(agent.status).toBe("awaiting_input");
    expect(agent.activeRunId).toBe("run_test");

    let outcome = "";
    await act(async () => {
      outcome = await agent.respondHitl("h", { decision: "approved" });
    });
    expect(outcome).toBe("ok");
    expect(transport.submitHitl).toHaveBeenCalledWith("h", { decision: "approved" });

    await act(async () => {
      await agent.cancelRun();
      await agent.steerRun("focus");
    });
    expect(transport.cancelRun).toHaveBeenCalledWith("run_test", undefined);
    expect(store.getSnapshot().runs["run_test"]?.steering).toEqual(["focus"]);
    act(() => agent.reconnect());
    expect(transport.reconnect).toHaveBeenCalled();
    act(() => agent.resetThread());
    expect(agent.status).toBe("idle");
  });

  it("rolls back HITL on failure and reconciles 409 conflicts", async () => {
    const store = createAvrelStore();
    const submit = vi
      .fn<(id: string) => Promise<HitlSubmitResult>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ status: 409, conflict: true, body: null })
      .mockRejectedValueOnce(new AvrelHttpError(409, "conflict"));
    const transport = fakeTransport({
      submitHitl: submit as unknown as AvrelTransport["submitHitl"],
    });
    let agent!: UseAvrelAgentResult;
    const onError = vi.fn();
    function Probe() {
      agent = useAvrelAgent();
      return null;
    }
    render(
      createElement(
        AvrelProvider,
        { store, transportInstance: transport, threadId: "thread_test", onError },
        createElement(Probe),
      ),
    );
    act(() => {
      store.applyEvent(ev("run.start", 1, { input_message_id: "m" }));
      store.applyEvent(
        ev("hitl.approval_request", 2, { request_id: "h", tool_name: "t", args: {} }),
      );
    });
    let outcome = "";
    await act(async () => {
      outcome = await agent.respondHitl("h", { decision: "approved" });
    });
    expect(outcome).toBe("error");
    expect(store.getSnapshot().hitlRequests["h"]?.submissionState).toBe("error");
    await act(async () => {
      outcome = await agent.respondHitl("h", { decision: "approved" });
    });
    expect(outcome).toBe("conflict");
    expect(store.getSnapshot().hitlRequests["h"]?.submissionState).toBe("resolved");
    await act(async () => {
      outcome = await agent.respondHitl("h", { decision: "approved" });
    });
    expect(outcome).toBe("locked");

    act(() => {
      store.applyEvent(
        ev("hitl.approval_request", 3, { request_id: "h2", tool_name: "t", args: {} }),
      );
    });
    await act(async () => {
      outcome = await agent.respondHitl("h2", { decision: "denied" });
    });
    expect(outcome).toBe("conflict");
    expect(onError).toHaveBeenCalled();
  });

  it("granular selectors do not re-render tool subscribers on text.delta", async () => {
    const store = createAvrelStore();
    const transport = fakeTransport();
    const renders = { tools: 0, messages: 0, misc: 0 };
    function Tools() {
      renders.tools += 1;
      const tools = useAvrelTools("run_test");
      return createElement("span", null, String(tools.length));
    }
    function Messages() {
      renders.messages += 1;
      const messages = useAvrelMessages("thread_test");
      return createElement("span", null, messages.map((m) => m.content).join(""));
    }
    function Misc() {
      renders.misc += 1;
      useAvrelReasoning("run_test");
      useAvrelPlan("run_test");
      useAvrelSubagents("run_test");
      useAvrelHitl("run_test");
      useAvrelArtifacts("thread_test");
      useAvrelCitations("a");
      useAvrelRun("run_test");
      const status = useAvrelTransportStatus();
      return createElement("i", null, status);
    }
    const view = render(
      createElement(
        StrictMode,
        null,
        createElement(
          AvrelProvider,
          { store, transportInstance: transport, threadId: "thread_test" },
          createElement(Tools),
          createElement(Messages),
          createElement(Misc),
        ),
      ),
    );
    act(() => {
      store.applyEvent(ev("run.start", 1, { input_message_id: "m" }));
      store.applyEvent(
        ev("tool.call", 2, { call_id: "c", name: "n", args: {}, status: "running" }),
      );
    });
    const toolsAfterTool = renders.tools;
    const messagesBefore = renders.messages;
    act(() => {
      store.applyEvent(ev("text.delta", 3, { message_id: "a", delta: "Hello " }));
      store.applyEvent(ev("text.delta", 4, { message_id: "a", delta: "world" }));
    });
    expect(renders.tools).toBe(toolsAfterTool);
    expect(renders.messages).toBeGreaterThan(messagesBefore);
    expect(view.container.textContent).toContain("Hello world");
    expect(view.container.textContent).toContain("1");
  });

  it("standalone useAvrelAgent builds transports from config and reports errors", async () => {
    let agent!: UseAvrelAgentResult;
    function Probe() {
      agent = useAvrelAgent({
        transportInstance: fakeTransport({
          createRun: async () => Promise.reject(new Error("nope")),
        }),
      });
      return null;
    }
    render(createElement(Probe));
    let result: string | null = "x";
    await act(async () => {
      result = await agent.sendMessage({ content: "hi", id: "fixed" });
    });
    expect(result).toBeNull();

    let bare!: UseAvrelAgentResult;
    function Bare() {
      bare = useAvrelAgent();
      return null;
    }
    render(createElement(Bare));
    await act(async () => {
      expect(await bare.sendMessage("x")).toBeNull();
      expect(await bare.respondHitl("none", { decision: "approved" })).toBe("locked");
      await bare.cancelRun();
      await bare.steerRun("x");
    });
  });

  it("throws when selector hooks are used outside the provider", () => {
    function Bad() {
      useAvrelTools("r");
      return null;
    }
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(createElement(Bad))).toThrow("AvrelProvider");
    spy.mockRestore();
  });

  it("creates SSE and WS transports from provider config", () => {
    function Probe() {
      const agent = useAvrelAgent();
      return createElement("b", null, agent.transport?.kind ?? "none");
    }
    const sse = render(
      createElement(AvrelProvider, { baseUrl: "http://127.0.0.1:9" }, createElement(Probe)),
    );
    expect(sse.container.textContent).toBe("sse");
    sse.unmount();
    const ws = render(
      createElement(
        AvrelProvider,
        { baseUrl: "http://127.0.0.1:9", transport: "ws", threadId: "t" },
        createElement(Probe),
      ),
    );
    expect(ws.container.textContent).toBe("ws");
  });
});
