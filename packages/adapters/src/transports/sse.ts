import { safeParseAvrelEvent, type AvrelEvent } from "@avrel/protocol";

import type { TransportStatus } from "../store/state.js";
import { backoffDelay, type BackoffOptions } from "./backoff.js";
import {
  AvrelHttpError,
  type AvrelTransport,
  type HitlSubmitPayload,
  type HitlSubmitResult,
  type RunCreatePayload,
  type RunCreateResult,
  type TransportHandlers,
} from "./types.js";

export interface SseMessage {
  /** Value of the `id:` field (sticky per the SSE spec until changed). */
  id: string | null;
  event: string | null;
  data: string;
}

/**
 * Incremental SSE parser (WHATWG event-stream). Feed decoded text chunks of any size;
 * complete events are returned. Comment lines (`: keepalive`) are counted, not dispatched.
 */
export class SseParser {
  #buffer = "";
  #data: string[] = [];
  #eventType: string | null = null;
  #lastId: string | null = null;
  #comments = 0;

  get comments(): number {
    return this.#comments;
  }

  get lastEventId(): string | null {
    return this.#lastId;
  }

  feed(chunk: string): SseMessage[] {
    this.#buffer += chunk;
    const out: SseMessage[] = [];
    for (;;) {
      const match = /\r\n|\r|\n/.exec(this.#buffer);
      if (!match) break;
      // A trailing CR may be the first half of CRLF split across chunks: wait for more.
      if (match[0] === "\r" && match.index === this.#buffer.length - 1) break;
      const line = this.#buffer.slice(0, match.index);
      this.#buffer = this.#buffer.slice(match.index + match[0].length);
      const message = this.#line(line);
      if (message) out.push(message);
    }
    return out;
  }

  #line(line: string): SseMessage | null {
    if (line === "") {
      const data = this.#data;
      const type = this.#eventType;
      this.#data = [];
      this.#eventType = null;
      if (data.length === 0) return null;
      return { id: this.#lastId, event: type, data: data.join("\n") };
    }
    if (line.startsWith(":")) {
      this.#comments += 1;
      return null;
    }
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    switch (field) {
      case "data":
        this.#data.push(value);
        break;
      case "event":
        this.#eventType = value;
        break;
      case "id":
        if (!value.includes("\0")) this.#lastId = value;
        break;
      default:
        break;
    }
    return null;
  }
}

export interface SseTransportOptions {
  /** Backend origin, e.g. `http://localhost:8000`. */
  baseUrl: string;
  headers?: Record<string, string> | (() => Record<string, string>);
  credentials?: RequestCredentials;
  fetch?: typeof fetch;
  /** Stall detector: reconnect when no bytes arrive for this long during an active stream (default 35s). */
  stallTimeoutMs?: number;
  backoff?: BackoffOptions;
  /** Maximum reconnect attempts before giving up (default Infinity). */
  maxReconnectAttempts?: number;
  /** Validate events with `@avrel/protocol` before dispatch (default true). */
  validate?: boolean;
}

interface ActiveStream {
  runId: string;
  controller: AbortController;
  lastEventId: string | null;
  terminal: boolean;
  attempt: number;
  generation: number;
}

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}${path}`;
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function isTerminalEvent(event: AvrelEvent): boolean {
  return (
    (event.type === "run.end" || event.type === "run.error") && event.parent_run_id === undefined
  );
}

/**
 * SSE (downstream) + HTTP POST (upstream) transport (FR-ADP-03).
 *
 * - `POST /avrel/runs` starts a run, then `GET /avrel/runs/{run_id}/stream` streams events.
 * - Reconnects with exponential backoff + full jitter, sending `Last-Event-ID`.
 * - 35s stall detector, heartbeat comment handling, AbortController cancellation.
 */
export function createSseTransport(options: SseTransportOptions): AvrelTransport {
  const fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
  const stallTimeoutMs = options.stallTimeoutMs ?? 35_000;
  const maxAttempts = options.maxReconnectAttempts ?? Number.POSITIVE_INFINITY;
  const validate = options.validate ?? true;

  let handlers: TransportHandlers | null = null;
  let status: TransportStatus = "idle";
  let closed = false;
  let lastEventId: string | null = null;
  const streams = new Map<string, ActiveStream>();
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const setStatus = (next: TransportStatus): void => {
    if (status === next) return;
    status = next;
    handlers?.onStatusChange?.(next);
  };

  const customHeaders = (): Record<string, string> =>
    typeof options.headers === "function" ? options.headers() : (options.headers ?? {});

  const request = async (
    path: string,
    init: {
      method: string;
      body?: unknown;
      headers?: Record<string, string>;
      signal?: AbortSignal;
    },
  ): Promise<Response> => {
    const response = await fetchImpl(joinUrl(options.baseUrl, path), {
      method: init.method,
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...customHeaders(),
        ...(init.headers ?? {}),
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      ...(options.credentials !== undefined ? { credentials: options.credentials } : {}),
      ...(init.signal ? { signal: init.signal } : {}),
    });
    return response;
  };

  const schedule = (fn: () => void, ms: number): ReturnType<typeof setTimeout> => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      fn();
    }, ms);
    timers.add(timer);
    return timer;
  };

  const dispatch = (stream: ActiveStream, message: SseMessage): void => {
    if (message.id !== null) {
      stream.lastEventId = message.id;
      lastEventId = message.id;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(message.data) as unknown;
    } catch {
      handlers?.onError?.({ message: "Invalid JSON in SSE data", code: "invalid_json" });
      return;
    }
    if (validate) {
      const result = safeParseAvrelEvent(parsed);
      if (!result.success) {
        handlers?.onError?.({
          message: "SSE data is not a valid Avrel event",
          code: "invalid_event",
        });
        return;
      }
      parsed = result.data;
    }
    const event = parsed as AvrelEvent;
    if (message.id === null) {
      stream.lastEventId = event.event_id;
      lastEventId = event.event_id;
    }
    handlers?.onEvent(event);
    if (isTerminalEvent(event)) stream.terminal = true;
  };

  const openStream = async (stream: ActiveStream): Promise<void> => {
    if (closed || stream.terminal) return;
    const generation = ++stream.generation;
    const controller = new AbortController();
    stream.controller = controller;
    setStatus(stream.attempt === 0 && status !== "reconnecting" ? "connecting" : "reconnecting");

    let stallTimer: ReturnType<typeof setTimeout> | null = null;
    let stalled = false;
    let activeReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    const armStall = (): void => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = schedule(() => {
        stallTimer = null;
        if (generation !== stream.generation) return;
        stalled = true;
        setStatus("degraded");
        controller.abort();
        // Mock/polyfill bodies are not always tied to the fetch signal; cancel explicitly.
        void activeReader?.cancel().catch(() => undefined);
      }, stallTimeoutMs);
    };

    const retry = (): void => {
      if (stallTimer) clearTimeout(stallTimer);
      if (closed || stream.terminal || generation !== stream.generation) return;
      if (stream.attempt >= maxAttempts) {
        setStatus("error");
        return;
      }
      const delay = backoffDelay(stream.attempt, options.backoff ?? {});
      stream.attempt += 1;
      setStatus("reconnecting");
      schedule(() => {
        if (generation !== stream.generation) return;
        void openStream(stream);
      }, delay);
    };

    let response: Response;
    try {
      response = await fetchImpl(
        joinUrl(options.baseUrl, `/avrel/runs/${encodeURIComponent(stream.runId)}/stream`),
        {
          method: "GET",
          headers: {
            accept: "text/event-stream",
            ...customHeaders(),
            ...(stream.lastEventId !== null ? { "last-event-id": stream.lastEventId } : {}),
          },
          ...(options.credentials !== undefined ? { credentials: options.credentials } : {}),
          signal: controller.signal,
        },
      );
    } catch (error) {
      if (closed || generation !== stream.generation) return;
      if (controller.signal.aborted && status !== "degraded") return;
      handlers?.onError?.({
        message: error instanceof Error ? error.message : "SSE connection failed",
      });
      retry();
      return;
    }
    if (closed || generation !== stream.generation) {
      void response.body?.cancel().catch(() => undefined);
      return;
    }
    if (!response.ok || !response.body) {
      const body = await readBody(response);
      handlers?.onError?.({
        message: `SSE stream failed with HTTP ${response.status}`,
        status: response.status,
      });
      void body;
      if (
        response.status >= 400 &&
        response.status < 500 &&
        response.status !== 408 &&
        response.status !== 429
      ) {
        setStatus("error");
        return;
      }
      retry();
      return;
    }

    stream.attempt = 0;
    setStatus("open");
    const parser = new SseParser();
    const decoder = new TextDecoder("utf-8");
    const reader = response.body.getReader();
    activeReader = reader;
    if (stalled) void reader.cancel().catch(() => undefined);
    armStall();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (generation !== stream.generation || closed) {
          void reader.cancel().catch(() => undefined);
          return;
        }
        if (done) break;
        armStall();
        const text = decoder.decode(value, { stream: true });
        for (const message of parser.feed(text)) dispatch(stream, message);
        if (stream.terminal) {
          void reader.cancel().catch(() => undefined);
          break;
        }
      }
    } catch (error) {
      if (generation !== stream.generation || closed) return;
      if (controller.signal.aborted && status !== "degraded") return;
      handlers?.onError?.({ message: error instanceof Error ? error.message : "SSE stream error" });
    } finally {
      if (stallTimer) clearTimeout(stallTimer);
    }
    if (stream.terminal) {
      streams.delete(stream.runId);
      if (streams.size === 0) setStatus("closed");
      return;
    }
    retry();
  };

  const attach = (runId: string): void => {
    const existing = streams.get(runId);
    if (existing) return;
    const stream: ActiveStream = {
      runId,
      controller: new AbortController(),
      lastEventId: null,
      terminal: false,
      attempt: 0,
      generation: 0,
    };
    streams.set(runId, stream);
    void openStream(stream);
  };

  return {
    kind: "sse",

    connect(next) {
      handlers = next;
      closed = false;
    },

    attachRun: attach,

    async createRun(payload: RunCreatePayload): Promise<RunCreateResult> {
      const response = await request("/avrel/runs", {
        method: "POST",
        body: { type: "run.create", ...payload },
      });
      const body = await readBody(response);
      if (!response.ok) {
        throw new AvrelHttpError(
          response.status,
          `POST /avrel/runs failed (${response.status})`,
          body,
        );
      }
      const record = (body ?? {}) as { run_id?: unknown; thread_id?: unknown };
      if (typeof record.run_id !== "string") {
        throw new AvrelHttpError(response.status, "POST /avrel/runs returned no run_id", body);
      }
      attach(record.run_id);
      return {
        runId: record.run_id,
        threadId: typeof record.thread_id === "string" ? record.thread_id : payload.thread_id,
      };
    },

    async submitHitl(requestId: string, payload: HitlSubmitPayload): Promise<HitlSubmitResult> {
      const response = await request(`/avrel/hitl/${encodeURIComponent(requestId)}`, {
        method: "POST",
        headers: { "idempotency-key": requestId },
        body: { type: "hitl.submit", request_id: requestId, ...payload },
      });
      const body = await readBody(response);
      if (response.status === 409) return { status: 409, conflict: true, body };
      if (!response.ok) {
        throw new AvrelHttpError(
          response.status,
          `POST /avrel/hitl failed (${response.status})`,
          body,
        );
      }
      return { status: response.status, conflict: false, body };
    },

    async cancelRun(runId: string, reason?: string): Promise<void> {
      const response = await request(`/avrel/runs/${encodeURIComponent(runId)}/cancel`, {
        method: "POST",
        body: { type: "run.cancel", run_id: runId, ...(reason !== undefined ? { reason } : {}) },
      });
      if (!response.ok) {
        const body = await readBody(response);
        throw new AvrelHttpError(response.status, `Cancel failed (${response.status})`, body);
      }
    },

    async steerRun(runId: string, instruction: string): Promise<void> {
      const response = await request(`/avrel/runs/${encodeURIComponent(runId)}/steer`, {
        method: "POST",
        body: { type: "run.steer", run_id: runId, instruction },
      });
      if (!response.ok) {
        const body = await readBody(response);
        throw new AvrelHttpError(response.status, `Steer failed (${response.status})`, body);
      }
    },

    reconnect() {
      for (const stream of streams.values()) {
        if (stream.terminal) continue;
        stream.controller.abort();
        stream.attempt = 0;
        void openStream(stream);
      }
    },

    close() {
      closed = true;
      for (const stream of streams.values()) {
        stream.generation += 1;
        stream.controller.abort();
      }
      streams.clear();
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      setStatus("closed");
    },

    getStatus: () => status,
    getLastEventId: () => lastEventId,
  };
}
