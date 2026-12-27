import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { backoffCeiling, backoffDelay } from "../src/transports/backoff.js";
import { createSseTransport, SseParser } from "../src/transports/sse.js";
import {
  AvrelHttpError,
  isConflictError,
  type TransportHandlers,
} from "../src/transports/types.js";
import { ev } from "./helpers.js";

const encoder = new TextEncoder();

function frame(event: ReturnType<typeof ev>): string {
  return `id: ${event.event_id}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

/** A controllable SSE response body. */
function sseBody() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  return {
    stream,
    push: (text: string | Uint8Array) =>
      controller.enqueue(typeof text === "string" ? encoder.encode(text) : text),
    close: () => controller.close(),
    error: (e: unknown) => controller.error(e),
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const tick = async (ms = 0) => {
  await vi.advanceTimersByTimeAsync(ms);
};

describe("SseParser", () => {
  it("parses fields, comments, CRLF and multi-line data", () => {
    const p = new SseParser();
    const out = p.feed(
      ": keepalive\r\nid: 1\r\nevent: x\r\ndata: a\r\ndata:b\r\n\r\nretry: 10\n\n",
    );
    expect(out).toEqual([{ id: "1", event: "x", data: "a\nb" }]);
    expect(p.comments).toBe(1);
    expect(p.lastEventId).toBe("1");
  });

  it("handles CRLF split across chunks and bare CR line endings", () => {
    const p = new SseParser();
    expect(p.feed("data: a\r")).toEqual([]);
    expect(p.feed("\ndata: b\r\r")).toEqual([]);
    expect(p.feed("\n")).toEqual([{ id: null, event: null, data: "a\nb" }]);
    expect(p.feed("id: z\rid: \0bad\n\n")).toEqual([]);
    expect(p.lastEventId).toBe("z");
  });
});

describe("backoff", () => {
  it("uses exponential ceilings capped at 15s with full jitter", () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((a) => backoffCeiling(a))).toEqual([
      500, 1000, 2000, 4000, 8000, 15000, 15000,
    ]);
    expect(backoffDelay(2, { random: () => 0.5 })).toBe(1000);
    expect(backoffDelay(-3, { random: () => 1 })).toBe(500);
    expect(backoffDelay(0)).toBeGreaterThanOrEqual(0);
  });
});

describe("SSE transport", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(fetchMock: typeof fetch, extra: Record<string, unknown> = {}) {
    const events: string[] = [];
    const statuses: string[] = [];
    const errors: string[] = [];
    const handlers: TransportHandlers = {
      onEvent: (e) => events.push(`${e.run_id}:${e.seq}`),
      onStatusChange: (s) => statuses.push(s),
      onError: (e) => errors.push(e.message),
    };
    const transport = createSseTransport({
      baseUrl: "http://api.test/",
      fetch: fetchMock,
      backoff: { random: () => 0.5 },
      headers: () => ({ authorization: "Bearer t" }),
      credentials: "include",
      ...extra,
    });
    transport.connect(handlers);
    return { transport, events, statuses, errors };
  }

  it("creates a run, streams events split across UTF-8 and SSE boundaries, ignores keepalive", async () => {
    const body = sseBody();
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      if (String(url).endsWith("/avrel/runs"))
        return json({ run_id: "run_test", thread_id: "thread_test" });
      return new Response(body.stream, {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      });
    }) as unknown as typeof fetch;
    const { transport, events, statuses } = setup(fetchMock);

    const created = await transport.createRun({
      thread_id: "thread_test",
      message: { id: "m", content: "héllo" },
    });
    expect(created).toEqual({ runId: "run_test", threadId: "thread_test" });
    await tick();
    const streamCall = calls.find((c) => c.url.includes("/stream"));
    expect(streamCall?.url).toBe("http://api.test/avrel/runs/run_test/stream");
    expect((streamCall?.init?.headers as Record<string, string>)["authorization"]).toBe("Bearer t");
    expect(streamCall?.init?.credentials).toBe("include");

    const e1 = ev("run.start", 1, { input_message_id: "m" });
    const e2 = ev("text.delta", 2, { message_id: "a", delta: "héllo ✓" });
    const bytes = encoder.encode(": keepalive\n\n" + frame(e1) + frame(e2));
    // split inside the multi-byte ✓ sequence
    const cut = bytes.indexOf(0xe2) + 1;
    body.push(bytes.slice(0, 7));
    body.push(bytes.slice(7, cut));
    await tick();
    body.push(bytes.slice(cut));
    await tick();
    expect(events).toEqual(["run_test:1", "run_test:2"]);
    expect(transport.getLastEventId()).toBe(e2.event_id);
    expect(statuses).toContain("open");
    expect(transport.getStatus()).toBe("open");

    body.push(frame(ev("run.end", 3, { status: "completed" })));
    await tick();
    expect(events).toHaveLength(3);
    expect(transport.getStatus()).toBe("closed");
    transport.close();
  });

  it("reconnects after a mid-stream disconnect with Last-Event-ID and backoff", async () => {
    const first = sseBody();
    const second = sseBody();
    const streamHeaders: Array<Record<string, string>> = [];
    let streamCount = 0;
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).includes("/stream")) {
        streamHeaders.push(init?.headers as Record<string, string>);
        streamCount += 1;
        return new Response(streamCount === 1 ? first.stream : second.stream, { status: 200 });
      }
      return json({ run_id: "run_test" });
    }) as unknown as typeof fetch;
    const { transport, events, statuses } = setup(fetchMock);
    await transport.createRun({ thread_id: "thread_test", message: { id: "m", content: "x" } });
    await tick();
    const e1 = ev("run.start", 1, { input_message_id: "m" });
    first.push(frame(e1));
    await tick();
    first.close();
    await tick();
    expect(statuses).toContain("reconnecting");
    await tick(250);
    expect(streamCount).toBe(2);
    expect(streamHeaders[1]?.["last-event-id"]).toBe(e1.event_id);
    second.push(frame(ev("text.delta", 2, { message_id: "a", delta: "y" })));
    await tick();
    expect(events).toEqual(["run_test:1", "run_test:2"]);
    expect(
      (await transport.createRun({ thread_id: "t", message: { id: "m", content: "x" } })).threadId,
    ).toBe("t");
    transport.close();
  });

  it("detects stalls after 35s of silence and reconnects; retries network and 5xx failures", async () => {
    const bodies = [sseBody(), sseBody(), sseBody()];
    let n = 0;
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      if (!String(url).includes("/stream")) return json({ run_id: "run_test" });
      n += 1;
      if (n === 2) throw new TypeError("network down");
      if (n === 3) return new Response("oops", { status: 503 });
      return new Response(bodies[n === 1 ? 0 : 2]?.stream ?? null, { status: 200 });
    }) as unknown as typeof fetch;
    const { transport, statuses, errors } = setup(fetchMock);
    transport.attachRun?.("run_test");
    transport.attachRun?.("run_test");
    await tick();
    expect(n).toBe(1);
    bodies[0]?.push(": keepalive\n\n");
    await tick(34_000);
    expect(n).toBe(1);
    await tick(1_000);
    expect(statuses).toContain("degraded");
    await tick(250); // retry 1 -> network error
    expect(n).toBe(2);
    await tick(500); // retry 2 -> 503
    expect(n).toBe(3);
    await tick(1000); // retry 3 -> ok
    expect(n).toBe(4);
    expect(errors).toContain("network down");
    transport.close();
  });

  it("stops on 4xx stream responses and gives up after max reconnect attempts", async () => {
    const fetchMock = vi.fn(
      async () => new Response("nope", { status: 404 }),
    ) as unknown as typeof fetch;
    const { transport, errors } = setup(fetchMock);
    transport.attachRun?.("r");
    await tick();
    expect(transport.getStatus()).toBe("error");
    expect(errors[0]).toContain("404");

    let calls = 0;
    const failing = vi.fn(async () => {
      calls += 1;
      throw new Error("down");
    }) as unknown as typeof fetch;
    const second = setup(failing, { maxReconnectAttempts: 1 });
    second.transport.attachRun?.("r");
    await tick();
    await tick(1000);
    expect(calls).toBe(2);
    expect(second.transport.getStatus()).toBe("error");
  });

  it("reports invalid JSON and invalid events without crashing", async () => {
    const body = sseBody();
    const fetchMock = vi.fn(
      async () => new Response(body.stream, { status: 200 }),
    ) as unknown as typeof fetch;
    const { transport, errors, events } = setup(fetchMock);
    transport.attachRun?.("run_test");
    await tick();
    body.push("data: {not json\n\n");
    body.push('data: {"type":"nope"}\n\n');
    body.push("event: ping\n\n");
    await tick();
    expect(errors).toEqual(["Invalid JSON in SSE data", "SSE data is not a valid Avrel event"]);
    expect(events).toEqual([]);
    transport.close();
  });

  it("uses event_id when the stream omits id fields, and supports unvalidated mode", async () => {
    const body = sseBody();
    const fetchMock = vi.fn(
      async () => new Response(body.stream, { status: 200 }),
    ) as unknown as typeof fetch;
    const { transport } = setup(fetchMock, { validate: false, headers: { "x-a": "b" } });
    transport.attachRun?.("run_test");
    await tick();
    const e = ev("run.start", 1, { input_message_id: "m" });
    body.push(`data: ${JSON.stringify(e)}\n\n`);
    await tick();
    expect(transport.getLastEventId()).toBe(e.event_id);
    transport.close();
  });

  it("manual reconnect restarts active streams", async () => {
    let n = 0;
    const fetchMock = vi.fn(async () => {
      n += 1;
      return new Response(sseBody().stream, { status: 200 });
    }) as unknown as typeof fetch;
    const { transport } = setup(fetchMock);
    transport.attachRun?.("run_test");
    await tick();
    transport.reconnect();
    await tick();
    expect(n).toBe(2);
    transport.close();
    transport.reconnect();
  });

  it("close aborts streams and ignores late chunks", async () => {
    const body = sseBody();
    const fetchMock = vi.fn(
      async () => new Response(body.stream, { status: 200 }),
    ) as unknown as typeof fetch;
    const { transport, events } = setup(fetchMock);
    transport.attachRun?.("run_test");
    await tick();
    transport.close();
    expect(transport.getStatus()).toBe("closed");
    body.push(frame(ev("run.start", 1, { input_message_id: "m" })));
    await tick();
    expect(events).toEqual([]);
  });

  it("POSTs HITL with Idempotency-Key, maps 409 to conflict, throws on other errors", async () => {
    const seen: Array<{ url: string; init: RequestInit | undefined }> = [];
    let hitlStatus = 200;
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      seen.push({ url: String(url), init });
      if (String(url).includes("/hitl/")) return json({ ok: hitlStatus < 300 }, hitlStatus);
      if (String(url).includes("/cancel")) return new Response(null, { status: 500 });
      if (String(url).includes("/steer")) return json({}, 200);
      return json({ detail: "bad" }, 422);
    }) as unknown as typeof fetch;
    const { transport } = setup(fetchMock, { headers: { "x-static": "1" } });
    const ok = await transport.submitHitl("req 1", { decision: "approved" });
    expect(ok).toMatchObject({ status: 200, conflict: false });
    expect(seen[0]?.url).toBe("http://api.test/avrel/hitl/req%201");
    expect((seen[0]?.init?.headers as Record<string, string>)["idempotency-key"]).toBe("req 1");
    expect((seen[0]?.init?.headers as Record<string, string>)["x-static"]).toBe("1");
    expect(JSON.parse(String(seen[0]?.init?.body))).toEqual({
      type: "hitl.submit",
      request_id: "req 1",
      decision: "approved",
    });
    hitlStatus = 409;
    expect((await transport.submitHitl("req", { decision: "denied" })).conflict).toBe(true);
    hitlStatus = 500;
    await expect(transport.submitHitl("req", { decision: "denied" })).rejects.toBeInstanceOf(
      AvrelHttpError,
    );
    await expect(transport.cancelRun("run_test")).rejects.toMatchObject({ status: 500 });
    await transport.steerRun("run_test", "go");
    await expect(
      transport.createRun({ thread_id: "t", message: { id: "m", content: "" } }),
    ).rejects.toMatchObject({
      status: 422,
    });
    expect(isConflictError(new AvrelHttpError(409, "c"))).toBe(true);
    expect(isConflictError(new Error("x"))).toBe(false);
  });

  it("cancel succeeds and createRun rejects when run_id is missing", async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes("/cancel")) return json({ ok: true });
      if (String(url).includes("/steer")) return json({}, 400);
      return new Response("", { status: 200 });
    }) as unknown as typeof fetch;
    const { transport } = setup(fetchMock);
    await transport.cancelRun("run_test", "user");
    await expect(transport.steerRun("run_test", "x")).rejects.toMatchObject({ status: 400 });
    await expect(
      transport.createRun({ thread_id: "t", message: { id: "m", content: "" } }),
    ).rejects.toThrow("no run_id");
  });
});
