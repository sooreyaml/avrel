import { safeParseAvrelAction, safeParseAvrelEvent, type AvrelEvent } from "@avrel/protocol";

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

/** Minimal WebSocket surface (browser `WebSocket` compatible) so tests can inject a mock. */
export interface WebSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

export interface WsTransportOptions {
  baseUrl: string;
  threadId: string;
  /** Resume cursor sent as `?last_event_id=` on the first connection. */
  lastEventId?: string | null;
  webSocketFactory?: WebSocketFactory;
  /** Heartbeat ping interval (default 20s). */
  pingIntervalMs?: number;
  /** Time to wait for a pong before reconnecting (default 10s). */
  pongTimeoutMs?: number;
  /** How long outbound frames wait for a reconnect before failing (default 10s). */
  queueTimeoutMs?: number;
  backoff?: BackoffOptions;
  maxReconnectAttempts?: number;
  validate?: boolean;
  /** Resolve `run.create` acknowledgements; default resolves immediately with a generated id. */
  now?: () => number;
}

interface QueuedFrame {
  frame: Record<string, unknown>;
  queuedAt: number;
  resolve: () => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface PendingCreate {
  threadId: string;
  resolve: (result: RunCreateResult) => void;
  reject: (error: Error) => void;
}

interface PendingHitl {
  resolve: (result: HitlSubmitResult) => void;
  reject: (error: Error) => void;
}

const OPEN = 1;

function defaultFactory(url: string): WebSocketLike {
  return new WebSocket(url) as unknown as WebSocketLike;
}

function toWsUrl(baseUrl: string, threadId: string, lastEventId: string | null): string {
  const url = new URL(baseUrl.replace(/\/+$/, "") + "/avrel/ws");
  url.protocol =
    url.protocol === "https:" ? "wss:" : url.protocol === "http:" ? "ws:" : url.protocol;
  url.searchParams.set("thread_id", threadId);
  if (lastEventId !== null) url.searchParams.set("last_event_id", lastEventId);
  return url.toString();
}

/**
 * Full-duplex WebSocket transport (FR-ADP-03) for `WS /avrel/ws?thread_id=&last_event_id=`.
 * Sends all 6 client actions, heartbeats every 20s with a 10s pong timeout, reconnects with
 * jittered backoff and resumes from `last_event_id`, and queues outbound frames during reconnects.
 */
export function createWsTransport(options: WsTransportOptions): AvrelTransport {
  const factory = options.webSocketFactory ?? defaultFactory;
  const pingIntervalMs = options.pingIntervalMs ?? 20_000;
  const pongTimeoutMs = options.pongTimeoutMs ?? 10_000;
  const queueTimeoutMs = options.queueTimeoutMs ?? 10_000;
  const maxAttempts = options.maxReconnectAttempts ?? Number.POSITIVE_INFINITY;
  const validate = options.validate ?? true;
  const now = options.now ?? (() => Date.now());

  let handlers: TransportHandlers | null = null;
  let status: TransportStatus = "idle";
  let socket: WebSocketLike | null = null;
  let closed = false;
  let attempt = 0;
  let generation = 0;
  let lastEventId: string | null = options.lastEventId ?? null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let pongTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  const queue: QueuedFrame[] = [];
  const pendingCreates: PendingCreate[] = [];
  const pendingHitl = new Map<string, PendingHitl>();

  const setStatus = (next: TransportStatus): void => {
    if (status === next) return;
    status = next;
    handlers?.onStatusChange?.(next);
  };

  const isOpen = (): boolean => socket !== null && socket.readyState === OPEN;

  const clearHeartbeat = (): void => {
    if (pingTimer) clearInterval(pingTimer);
    if (pongTimer) clearTimeout(pongTimer);
    pingTimer = null;
    pongTimer = null;
  };

  const sendRaw = (frame: Record<string, unknown>): void => {
    socket?.send(JSON.stringify(frame));
  };

  const flushQueue = (): void => {
    while (queue.length > 0 && isOpen()) {
      const item = queue.shift();
      if (!item) break;
      clearTimeout(item.timer);
      try {
        sendRaw(item.frame);
        item.resolve();
      } catch (error) {
        item.reject(error instanceof Error ? error : new Error("WebSocket send failed"));
      }
    }
  };

  const scheduleReconnect = (): void => {
    if (closed || reconnectTimer) return;
    if (attempt >= maxAttempts) {
      setStatus("error");
      return;
    }
    const delay = backoffDelay(attempt, options.backoff ?? {});
    attempt += 1;
    setStatus("reconnecting");
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      open();
    }, delay);
  };

  const dropSocket = (): void => {
    const current = socket;
    socket = null;
    generation += 1;
    clearHeartbeat();
    if (current) {
      current.onopen = null;
      current.onmessage = null;
      current.onclose = null;
      current.onerror = null;
      try {
        current.close();
      } catch {
        // ignore
      }
    }
  };

  const startHeartbeat = (): void => {
    clearHeartbeat();
    pingTimer = setInterval(() => {
      if (!isOpen()) return;
      sendRaw({ type: "ping", ts: new Date(now()).toISOString() });
      if (pongTimer) return;
      pongTimer = setTimeout(() => {
        pongTimer = null;
        handlers?.onError?.({ message: "WebSocket heartbeat timed out", code: "pong_timeout" });
        dropSocket();
        scheduleReconnect();
      }, pongTimeoutMs);
    }, pingIntervalMs);
  };

  const handleFrame = (raw: unknown): void => {
    if (typeof raw !== "string") return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      handlers?.onError?.({ message: "Invalid JSON WebSocket frame", code: "invalid_json" });
      return;
    }
    if (typeof parsed !== "object" || parsed === null) return;
    const frame = parsed as Record<string, unknown>;
    const type = frame["type"];

    if (type === "ping") {
      if (isOpen()) sendRaw({ type: "pong", ts: new Date(now()).toISOString() });
      return;
    }
    if (type === "pong") {
      if (pongTimer) clearTimeout(pongTimer);
      pongTimer = null;
      return;
    }
    if (type === "run.created") {
      const index = pendingCreates.findIndex((p) => p.threadId === frame["thread_id"]);
      const pending = index >= 0 ? pendingCreates.splice(index, 1)[0] : pendingCreates.shift();
      if (pending && typeof frame["run_id"] === "string") {
        pending.resolve({
          runId: frame["run_id"],
          threadId: typeof frame["thread_id"] === "string" ? frame["thread_id"] : pending.threadId,
        });
      }
      return;
    }
    if (type === "hitl.ack") {
      const requestId = frame["request_id"];
      if (typeof requestId !== "string") return;
      const pending = pendingHitl.get(requestId);
      if (!pending) return;
      pendingHitl.delete(requestId);
      const code = typeof frame["status"] === "number" ? frame["status"] : 200;
      if (code === 409) pending.resolve({ status: 409, conflict: true, body: frame });
      else if (code >= 400)
        pending.reject(new AvrelHttpError(code, `hitl.submit failed (${code})`, frame));
      else pending.resolve({ status: code, conflict: false, body: frame });
      return;
    }
    if (type === "error") {
      const requestId = frame["request_id"];
      const code = typeof frame["status"] === "number" ? frame["status"] : 400;
      if (typeof requestId === "string" && pendingHitl.has(requestId)) {
        const pending = pendingHitl.get(requestId);
        pendingHitl.delete(requestId);
        if (code === 409) pending?.resolve({ status: 409, conflict: true, body: frame });
        else pending?.reject(new AvrelHttpError(code, String(frame["message"] ?? "error"), frame));
        return;
      }
      handlers?.onError?.({
        message: typeof frame["message"] === "string" ? frame["message"] : "Server error",
        status: code,
      });
      return;
    }

    if (validate) {
      const result = safeParseAvrelEvent(parsed);
      if (!result.success) {
        handlers?.onError?.({
          message: "WebSocket frame is not a valid Avrel event",
          code: "invalid_event",
        });
        return;
      }
      lastEventId = result.data.event_id;
      handlers?.onEvent(result.data);
      return;
    }
    const event = parsed as AvrelEvent;
    if (typeof event.event_id === "string") lastEventId = event.event_id;
    handlers?.onEvent(event);
  };

  function open(): void {
    if (closed) return;
    const gen = ++generation;
    setStatus(attempt === 0 && status !== "reconnecting" ? "connecting" : "reconnecting");
    let ws: WebSocketLike;
    try {
      ws = factory(toWsUrl(options.baseUrl, options.threadId, lastEventId));
    } catch (error) {
      handlers?.onError?.({ message: error instanceof Error ? error.message : "WebSocket failed" });
      scheduleReconnect();
      return;
    }
    socket = ws;
    ws.onopen = () => {
      if (gen !== generation || closed) return;
      attempt = 0;
      setStatus("open");
      flushQueue();
      startHeartbeat();
    };
    ws.onmessage = (event) => {
      if (gen !== generation || closed) return;
      handleFrame(event.data);
    };
    ws.onclose = () => {
      if (gen !== generation || closed) return;
      socket = null;
      clearHeartbeat();
      scheduleReconnect();
    };
    ws.onerror = () => {
      if (gen !== generation || closed) return;
      handlers?.onError?.({ message: "WebSocket error", code: "ws_error" });
    };
  }

  const send = (frame: Record<string, unknown>): Promise<void> => {
    if (closed) return Promise.reject(new Error("Transport is closed"));
    const action = safeParseAvrelAction(frame);
    if (!action.success) return Promise.reject(new Error("Invalid Avrel action"));
    if (isOpen()) {
      sendRaw(frame);
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const item: QueuedFrame = {
        frame,
        queuedAt: now(),
        resolve,
        reject,
        timer: setTimeout(() => {
          const index = queue.indexOf(item);
          if (index >= 0) queue.splice(index, 1);
          reject(new Error("WebSocket reconnect timed out before the frame could be sent"));
        }, queueTimeoutMs),
      };
      queue.push(item);
    });
  };

  return {
    kind: "ws",

    connect(next) {
      handlers = next;
      closed = false;
      if (!socket) open();
    },

    createRun(payload: RunCreatePayload) {
      return new Promise<RunCreateResult>((resolve, reject) => {
        const pending: PendingCreate = { threadId: payload.thread_id, resolve, reject };
        pendingCreates.push(pending);
        send({ type: "run.create", ...payload }).catch((error: unknown) => {
          const index = pendingCreates.indexOf(pending);
          if (index >= 0) pendingCreates.splice(index, 1);
          reject(error instanceof Error ? error : new Error("run.create failed"));
        });
      });
    },

    submitHitl(requestId: string, payload: HitlSubmitPayload) {
      return new Promise<HitlSubmitResult>((resolve, reject) => {
        pendingHitl.set(requestId, { resolve, reject });
        send({ type: "hitl.submit", request_id: requestId, ...payload }).catch((error: unknown) => {
          pendingHitl.delete(requestId);
          reject(error instanceof Error ? error : new Error("hitl.submit failed"));
        });
      });
    },

    async cancelRun(runId: string, reason?: string) {
      await send({
        type: "run.cancel",
        run_id: runId,
        ...(reason !== undefined ? { reason } : {}),
      });
    },

    async steerRun(runId: string, instruction: string) {
      await send({ type: "run.steer", run_id: runId, instruction });
    },

    reconnect() {
      if (closed) return;
      dropSocket();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = null;
      attempt = 0;
      open();
    },

    close() {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = null;
      dropSocket();
      for (const item of queue.splice(0)) {
        clearTimeout(item.timer);
        item.reject(new Error("Transport closed"));
      }
      for (const pending of pendingCreates.splice(0)) pending.reject(new Error("Transport closed"));
      for (const pending of pendingHitl.values()) pending.reject(new Error("Transport closed"));
      pendingHitl.clear();
      setStatus("closed");
    },

    getStatus: () => status,
    getLastEventId: () => lastEventId,
  };
}
