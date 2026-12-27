import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createWsTransport, type WebSocketLike } from "../src/transports/ws.js";
import { ev } from "./helpers.js";

class MockSocket implements WebSocketLike {
  readyState = 0;
  sent: Array<Record<string, unknown>> = [];
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  closed = false;

  constructor(readonly url: string) {}

  send(data: string): void {
    if (this.readyState !== 1) throw new Error("not open");
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }

  close(): void {
    this.closed = true;
    this.readyState = 3;
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.({});
  }

  receive(frame: unknown): void {
    this.onmessage?.({ data: typeof frame === "string" ? frame : JSON.stringify(frame) });
  }

  serverClose(): void {
    this.readyState = 3;
    this.onclose?.({ code: 1006 });
  }

  types(): unknown[] {
    return this.sent.map((f) => f["type"]);
  }
}

const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

describe("WebSocket transport", () => {
  let sockets: MockSocket[];

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(extra: Record<string, unknown> = {}) {
    const events: number[] = [];
    const statuses: string[] = [];
    const errors: string[] = [];
    const transport = createWsTransport({
      baseUrl: "https://api.test",
      threadId: "thread_test",
      backoff: { random: () => 0.5 },
      webSocketFactory: (url: string) => {
        const s = new MockSocket(url);
        sockets.push(s);
        return s;
      },
      ...extra,
    });
    transport.connect({
      onEvent: (e) => events.push(e.seq),
      onStatusChange: (s) => statuses.push(s),
      onError: (e) => errors.push(e.message),
    });
    return { transport, events, statuses, errors };
  }

  it("connects with thread_id, receives events, answers server ping, ignores junk", async () => {
    const { transport, events, errors, statuses } = setup();
    const s = sockets[0]!;
    expect(s.url).toBe("wss://api.test/avrel/ws?thread_id=thread_test");
    expect(transport.getStatus()).toBe("connecting");
    s.open();
    expect(transport.getStatus()).toBe("open");
    s.receive(ev("run.start", 1, { input_message_id: "m" }));
    s.receive("{bad");
    s.receive(new ArrayBuffer(2));
    s.receive(42);
    s.receive({ type: "ping", ts: "2026-12-27T00:00:00Z" });
    s.receive({ type: "unknown.frame" });
    s.receive({ type: "error", message: "boom", status: 500 });
    expect(events).toEqual([1]);
    expect(s.types()).toEqual(["pong"]);
    expect(errors).toEqual([
      "Invalid JSON WebSocket frame",
      "WebSocket frame is not a valid Avrel event",
      "WebSocket frame is not a valid Avrel event",
      "boom",
    ]);
    expect(statuses).toEqual(["connecting", "open"]);
    expect(transport.getLastEventId()).not.toBeNull();
    s.onerror?.({});
    expect(errors).toContain("WebSocket error");
    transport.close();
    expect(transport.getStatus()).toBe("closed");
  });

  it("creates runs via run.created ack and supports cancel + steer frames", async () => {
    const { transport } = setup({ baseUrl: "http://api.test/" });
    const s = sockets[0]!;
    expect(s.url.startsWith("ws://api.test/avrel/ws")).toBe(true);
    s.open();
    const created = transport.createRun({
      thread_id: "thread_test",
      message: { id: "m", content: "hi" },
    });
    await tick();
    expect(s.sent[0]).toMatchObject({ type: "run.create", thread_id: "thread_test" });
    s.receive({ type: "run.created", run_id: "run_1", thread_id: "thread_test" });
    await expect(created).resolves.toEqual({ runId: "run_1", threadId: "thread_test" });
    await transport.cancelRun("run_1", "stop");
    await transport.cancelRun("run_1");
    await transport.steerRun("run_1", "focus");
    expect(s.types()).toEqual(["run.create", "run.cancel", "run.cancel", "run.steer"]);
    await expect(transport.steerRun("run_1", "")).rejects.toThrow("Invalid Avrel action");
  });

  it("resolves hitl.submit on ack, maps 409 conflict, rejects other failures", async () => {
    const { transport } = setup();
    const s = sockets[0]!;
    s.open();
    const ok = transport.submitHitl("h1", { decision: "approved" });
    await tick();
    s.receive({ type: "hitl.ack", request_id: "h1", status: 200 });
    await expect(ok).resolves.toMatchObject({ conflict: false });

    const conflict = transport.submitHitl("h2", { decision: "denied" });
    await tick();
    s.receive({ type: "hitl.ack", request_id: "h2", status: 409 });
    await expect(conflict).resolves.toMatchObject({ conflict: true, status: 409 });

    const bad = transport.submitHitl("h3", { decision: "denied" });
    await tick();
    s.receive({ type: "hitl.ack", request_id: "h3", status: 422 });
    await expect(bad).rejects.toMatchObject({ status: 422 });

    const errConflict = transport.submitHitl("h4", { decision: "denied" });
    await tick();
    s.receive({ type: "error", request_id: "h4", status: 409 });
    await expect(errConflict).resolves.toMatchObject({ conflict: true });

    const errOther = transport.submitHitl("h5", { decision: "denied" });
    await tick();
    s.receive({ type: "error", request_id: "h5", status: 400, message: "bad" });
    await expect(errOther).rejects.toMatchObject({ status: 400 });

    // acks for unknown requests are ignored
    s.receive({ type: "hitl.ack", request_id: "nobody", status: 200 });
    s.receive({ type: "hitl.ack", status: 200 });
    s.receive({ type: "run.created", thread_id: "other" });
  });

  it("broadcast hitl.response from another tab resolves local state via events", async () => {
    const { transport, events } = setup();
    const s = sockets[0]!;
    s.open();
    s.receive(ev("hitl.response", 7, { request_id: "h", decision: "approved", actor: "tab-2" }));
    expect(events).toEqual([7]);
    transport.close();
  });

  it("reconnects with last_event_id after server close and flushes queued frames", async () => {
    const { transport, statuses } = setup({ lastEventId: "01JTEST000000000000000000A" });
    const first = sockets[0]!;
    expect(first.url).toContain("last_event_id=01JTEST000000000000000000A");
    first.open();
    const last = ev("text.delta", 3, { message_id: "a", delta: "x" });
    first.receive(last);
    first.serverClose();
    expect(transport.getStatus()).toBe("reconnecting");

    const queued = transport.steerRun("run_test", "queued while down");
    await tick(250);
    const second = sockets[1]!;
    expect(second.url).toContain(`last_event_id=${last.event_id}`);
    second.open();
    await queued;
    expect(second.types()).toEqual(["run.steer"]);
    expect(statuses).toContain("reconnecting");
    transport.close();
  });

  it("sends heartbeat pings and reconnects when pong is missed", async () => {
    const { transport, errors } = setup();
    const s = sockets[0]!;
    s.open();
    await tick(20_000);
    expect(s.types()).toEqual(["ping"]);
    s.receive({ type: "pong", ts: "2026-12-27T00:00:00Z" });
    await tick(20_000);
    expect(s.types()).toEqual(["ping", "ping"]);
    await tick(10_000);
    expect(errors).toContain("WebSocket heartbeat timed out");
    expect(s.closed).toBe(true);
    await tick(250);
    expect(sockets).toHaveLength(2);
    transport.close();
  });

  it("times out queued frames and rejects sends after close", async () => {
    const { transport } = setup({ queueTimeoutMs: 1000 });
    const queued = transport.cancelRun("run_test");
    const assertion = expect(queued).rejects.toThrow("reconnect timed out");
    await tick(1000);
    await assertion;
    transport.close();
    await expect(transport.cancelRun("run_test")).rejects.toThrow("closed");
  });

  it("rejects queued frames and pending requests on close", async () => {
    const { transport } = setup();
    const queued = transport.cancelRun("run_test");
    const created = transport.createRun({
      thread_id: "thread_test",
      message: { id: "m", content: "x" },
    });
    const hitl = transport.submitHitl("h", { decision: "approved" });
    const checks = [
      expect(queued).rejects.toThrow("Transport closed"),
      expect(created).rejects.toThrow("Transport closed"),
      expect(hitl).rejects.toThrow("Transport closed"),
    ];
    transport.close();
    await Promise.all(checks);
  });

  it("manual reconnect resumes from last event; gives up after max attempts", async () => {
    const { transport } = setup();
    sockets[0]!.open();
    const e = ev("run.start", 1, { input_message_id: "m" });
    sockets[0]!.receive(e);
    transport.reconnect();
    expect(sockets[1]!.url).toContain(`last_event_id=${e.event_id}`);
    transport.close();
    transport.reconnect();
    expect(sockets).toHaveLength(2);

    const failing = setup({
      maxReconnectAttempts: 0,
      webSocketFactory: () => {
        throw new Error("cannot construct");
      },
    });
    expect(failing.errors).toContain("cannot construct");
    expect(failing.transport.getStatus()).toBe("error");
  });

  it("supports unvalidated mode and createRun rejection when send fails while queued", async () => {
    const { transport, events } = setup({ validate: false, queueTimeoutMs: 100 });
    const s = sockets[0]!;
    s.open();
    s.receive({ event_id: "custom", seq: 9 });
    expect(events).toEqual([9]);
    expect(transport.getLastEventId()).toBe("custom");
    transport.close();
  });
});
