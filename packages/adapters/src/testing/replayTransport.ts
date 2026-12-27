import { parseAvrelEvent, type AvrelEvent } from "@avrel/protocol";

import type { TransportStatus } from "../store/state.js";
import type {
  AvrelTransport,
  HitlSubmitPayload,
  HitlSubmitResult,
  RunCreatePayload,
  RunCreateResult,
  TransportHandlers,
} from "../transports/types.js";

export type ReplaySpeed = number | "step";

export interface ReplayTransportOptions {
  /**
   * Playback speed multiplier relative to recorded `ts` gaps (default 1).
   * `"step"` disables timers: call `step()` to emit the next event.
   */
  speed?: ReplaySpeed;
  /** Cap on the delay between two events in ms (default 2,000 at 1x). */
  maxDelayMs?: number;
  /** Loop back to the start when the trace finishes (default false). */
  loop?: boolean;
  /** Validate events (default true). */
  validate?: boolean;
}

export interface ReplayTransport extends AvrelTransport {
  readonly kind: "replay";
  /** Emit the next event (step mode) or skip the pending delay. Returns false when finished. */
  step(): boolean;
  play(): void;
  pause(): void;
  /** Restart from the beginning. */
  restart(): void;
  /** Resolves when every event has been emitted (never resolves in loop mode). */
  finished(): Promise<void>;
  /** Actions received from the UI, in order (for assertions). */
  readonly actions: ReadonlyArray<Record<string, unknown>>;
  readonly position: number;
  readonly length: number;
}

/** Parse JSONL text (one Avrel event per line) into events. */
export function parseJsonlEvents(jsonl: string): AvrelEvent[] {
  return jsonl
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => parseAvrelEvent(JSON.parse(line) as unknown));
}

/**
 * Deterministic fixture replay transport for Storybook and Showcase replay mode (AVR-014).
 * Replays recorded events with their original timing scaled by `speed`, needs no network or API keys.
 */
export function createReplayTransport(
  events: readonly AvrelEvent[] | string,
  options: ReplayTransportOptions = {},
): ReplayTransport {
  const trace: AvrelEvent[] = typeof events === "string" ? parseJsonlEvents(events) : [...events];
  const speed = options.speed ?? 1;
  const maxDelayMs = options.maxDelayMs ?? 2000;
  const loop = options.loop ?? false;

  let handlers: TransportHandlers | null = null;
  let status: TransportStatus = "idle";
  let index = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let paused = speed === "step";
  let closed = false;
  let lastEventId: string | null = null;
  let runCounter = 0;
  const actions: Array<Record<string, unknown>> = [];
  let resolveFinished: (() => void) | null = null;
  const finishedPromise = new Promise<void>((resolve) => {
    resolveFinished = resolve;
  });

  const setStatus = (next: TransportStatus): void => {
    if (status === next) return;
    status = next;
    handlers?.onStatusChange?.(next);
  };

  const clearTimer = (): void => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  const emitNext = (): boolean => {
    if (closed) return false;
    if (index >= trace.length) {
      if (loop && trace.length > 0) {
        index = 0;
      } else {
        setStatus("closed");
        resolveFinished?.();
        return false;
      }
    }
    const event = trace[index];
    index += 1;
    if (!event) return false;
    lastEventId = event.event_id;
    handlers?.onEvent(event);
    return index < trace.length || loop;
  };

  const delayBefore = (nextIndex: number): number => {
    if (speed === "step" || nextIndex === 0 || nextIndex >= trace.length) return 0;
    const prev = trace[nextIndex - 1];
    const next = trace[nextIndex];
    if (!prev || !next) return 0;
    const gap = Date.parse(next.ts) - Date.parse(prev.ts);
    if (!Number.isFinite(gap) || gap <= 0) return 0;
    return Math.min(maxDelayMs, gap / Math.max(speed, 0.0001));
  };

  const scheduleNext = (): void => {
    clearTimer();
    if (closed || paused) return;
    if (index >= trace.length && !loop) {
      setStatus("closed");
      resolveFinished?.();
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      emitNext();
      scheduleNext();
    }, delayBefore(index));
  };

  return {
    kind: "replay",
    actions,
    get position() {
      return index;
    },
    length: trace.length,

    connect(next) {
      handlers = next;
      closed = false;
      setStatus("open");
      scheduleNext();
    },

    step() {
      clearTimer();
      const more = emitNext();
      if (!more && index >= trace.length && !loop) {
        setStatus("closed");
        resolveFinished?.();
      }
      return more;
    },

    play() {
      paused = false;
      scheduleNext();
    },

    pause() {
      paused = true;
      clearTimer();
    },

    restart() {
      clearTimer();
      index = 0;
      lastEventId = null;
      scheduleNext();
    },

    finished: () => finishedPromise,

    createRun(payload: RunCreatePayload): Promise<RunCreateResult> {
      actions.push({ type: "run.create", ...payload });
      runCounter += 1;
      const first = trace.find((e) => e.type === "run.start" && e.parent_run_id === undefined);
      return Promise.resolve({
        runId: first?.run_id ?? `replay_run_${runCounter}`,
        threadId: payload.thread_id,
      });
    },

    submitHitl(requestId: string, payload: HitlSubmitPayload): Promise<HitlSubmitResult> {
      actions.push({ type: "hitl.submit", request_id: requestId, ...payload });
      return Promise.resolve({ status: 200, conflict: false, body: null });
    },

    cancelRun(runId: string, reason?: string): Promise<void> {
      actions.push({
        type: "run.cancel",
        run_id: runId,
        ...(reason !== undefined ? { reason } : {}),
      });
      return Promise.resolve();
    },

    steerRun(runId: string, instruction: string): Promise<void> {
      actions.push({ type: "run.steer", run_id: runId, instruction });
      return Promise.resolve();
    },

    reconnect() {
      // Replay is local; nothing to resume.
    },

    close() {
      closed = true;
      clearTimer();
      setStatus("closed");
    },

    getStatus: () => status,
    getLastEventId: () => lastEventId,
  };
}

/** Alias kept for callers that prefer the "mock" naming. */
export const createMockTransport = createReplayTransport;
