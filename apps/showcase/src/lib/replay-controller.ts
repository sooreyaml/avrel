import type {
  AvrelTransport,
  HitlSubmitPayload,
  HitlSubmitResult,
  TransportHandlers,
} from "@avrel/adapters";
import { createReplayTransport, type ReplayTransport } from "@avrel/adapters/testing";
import { parseAvrelEvent, type AvrelEvent } from "@avrel/protocol";

export type PlaybackSpeed = 0.5 | 1 | 2;
export type PlaybackStatus =
  "ready" | "playing" | "paused" | "awaiting_input" | "reconnecting" | "completed";

export interface ReplaySnapshot {
  position: number;
  length: number;
  status: PlaybackStatus;
  speed: PlaybackSpeed;
  interactive: boolean;
  simulateReconnect: boolean;
  pendingRequestId: string | null;
  events: readonly AvrelEvent[];
}

export interface ReplayControllerOptions {
  /** Base interval between events at 1x. */
  intervalMs?: number;
  reconnectMs?: number;
  interactive?: boolean;
  simulateReconnect?: boolean;
  speed?: PlaybackSpeed;
}

function isRequest(
  event: AvrelEvent,
): event is Extract<AvrelEvent, { type: "hitl.approval_request" | "hitl.question_request" }> {
  return event.type === "hitl.approval_request" || event.type === "hitl.question_request";
}

/**
 * Playback controller around the canonical replay transport.
 * The underlying transport always advances one recorded event at a time, which
 * lets the controller pause at human-input gates and change speed mid-run.
 */
export class ReplayController implements AvrelTransport {
  readonly kind = "replay" as const;
  private readonly replay: ReplayTransport;
  private handlers: TransportHandlers | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<() => void>();
  private status: PlaybackStatus = "ready";
  private speed: PlaybackSpeed;
  private interactive: boolean;
  private simulateReconnect: boolean;
  private reconnected = false;
  private pending: string | null = null;
  private resumeAfterGate = false;
  private emitted: AvrelEvent[] = [];
  private responses = new Map<string, HitlSubmitPayload>();
  private closed = false;
  private snapshot: ReplaySnapshot;
  private readonly intervalMs: number;
  private readonly reconnectMs: number;

  constructor(
    readonly events: readonly AvrelEvent[],
    options: ReplayControllerOptions = {},
  ) {
    this.replay = createReplayTransport(events, { speed: "step" });
    this.speed = options.speed ?? 1;
    this.interactive = options.interactive ?? true;
    this.simulateReconnect = options.simulateReconnect ?? false;
    this.intervalMs = options.intervalMs ?? 450;
    this.reconnectMs = options.reconnectMs ?? 1400;
    this.snapshot = this.makeSnapshot();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = (): ReplaySnapshot => this.snapshot;

  private makeSnapshot(): ReplaySnapshot {
    return {
      position: this.replay.position,
      length: this.replay.length,
      status: this.status,
      speed: this.speed,
      interactive: this.interactive,
      simulateReconnect: this.simulateReconnect,
      pendingRequestId: this.pending,
      events: this.emitted,
    };
  }
  private publish(): void {
    this.snapshot = this.makeSnapshot();
    for (const listener of this.listeners) listener();
  }
  private clear(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  connect(handlers: TransportHandlers): void {
    this.closed = false;
    this.handlers = handlers;
    this.replay.connect({
      onEvent: (recorded) => {
        let event = recorded;
        if (event.type === "hitl.response") {
          const response = this.responses.get(event.payload.request_id);
          if (response) {
            event = parseAvrelEvent({
              ...event,
              payload: {
                request_id: event.payload.request_id,
                decision: response.decision,
                ...(response.edited_args ? { edited_args: response.edited_args } : {}),
                ...(response.answers ? { answers: response.answers } : {}),
                actor: "showcase-viewer",
              },
            });
          }
        }
        // Recorded fixtures contain historical deadlines. Give interactive viewers
        // the same response window relative to the moment the request is replayed.
        if (this.interactive && isRequest(event) && event.payload.expires_at) {
          const windowMs = Math.max(
            60000,
            Date.parse(event.payload.expires_at) - Date.parse(event.ts),
          );
          event = parseAvrelEvent({
            ...event,
            payload: {
              ...event.payload,
              expires_at: new Date(Date.now() + windowMs).toISOString(),
            },
          });
        }
        this.emitted = [...this.emitted, event];
        handlers.onEvent(event);
      },
      onStatusChange: (status) => handlers.onStatusChange?.(status),
      ...(handlers.onError ? { onError: handlers.onError } : {}),
    });
    if (this.status === "playing") this.schedule();
  }

  private emit(): boolean {
    if (this.closed || this.replay.position >= this.replay.length) return false;
    this.replay.step();
    const event = this.emitted[this.emitted.length - 1];
    if (this.replay.position >= this.replay.length) {
      this.status = "completed";
      this.pending = null;
    } else if (event && isRequest(event) && this.interactive) {
      this.resumeAfterGate = this.status === "playing";
      this.pending = event.payload.request_id;
      this.status = "awaiting_input";
    }
    return true;
  }

  private shouldReconnect(): boolean {
    return (
      this.simulateReconnect &&
      !this.reconnected &&
      this.replay.position >= Math.floor(this.replay.length / 2) &&
      this.replay.position < this.replay.length
    );
  }

  private schedule(): void {
    this.clear();
    if (this.closed || this.status !== "playing") return;
    this.timer = setTimeout(
      () => {
        this.timer = null;
        if (this.shouldReconnect()) {
          this.reconnected = true;
          this.status = "reconnecting";
          this.handlers?.onStatusChange?.("reconnecting");
          this.publish();
          this.timer = setTimeout(() => {
            this.timer = null;
            this.finishReconnect(true);
          }, this.reconnectMs / this.speed);
          return;
        }
        this.emit();
        this.publish();
        this.schedule();
      },
      this.replay.position === 0 ? 0 : this.intervalMs / this.speed,
    );
  }

  private finishReconnect(resume: boolean): void {
    this.handlers?.onStatusChange?.("open");
    this.status = resume ? "playing" : "paused";
    this.publish();
    if (resume) this.schedule();
  }

  play(): void {
    if (this.closed || this.status === "completed") return;
    if (this.status === "awaiting_input") {
      this.resumeAfterGate = true;
      return;
    }
    if (this.status === "reconnecting") return;
    this.status = "playing";
    this.publish();
    this.schedule();
  }

  pause(): void {
    if (this.status === "awaiting_input") {
      this.resumeAfterGate = false;
      return;
    }
    if (this.status === "reconnecting") {
      this.clear();
      this.finishReconnect(false);
      return;
    }
    if (this.status !== "playing") return;
    this.clear();
    this.status = "paused";
    this.publish();
  }

  step(): void {
    if (this.closed || this.status === "completed" || this.status === "awaiting_input") return;
    this.clear();
    if (this.status === "reconnecting") this.handlers?.onStatusChange?.("open");
    this.status = "paused";
    this.emit();
    this.publish();
  }

  /** Apply the recorded answer and continue. */
  useRecordedResponse(): void {
    if (!this.pending) return;
    const resume = this.resumeAfterGate;
    this.pending = null;
    this.status = "paused";
    this.emit();
    if (resume && this.getSnapshot().status !== "completed") {
      this.status = "playing";
      this.schedule();
    }
    this.publish();
  }

  setSpeed(speed: PlaybackSpeed): void {
    this.speed = speed;
    this.publish();
    if (this.status === "playing") this.schedule();
  }

  setInteractive(interactive: boolean): void {
    this.interactive = interactive;
    if (!interactive && this.pending) {
      this.useRecordedResponse();
      return;
    }
    this.publish();
  }

  setSimulateReconnect(enabled: boolean): void {
    this.simulateReconnect = enabled;
    this.publish();
  }

  createRun: AvrelTransport["createRun"] = (payload) => this.replay.createRun(payload);

  async submitHitl(requestId: string, payload: HitlSubmitPayload): Promise<HitlSubmitResult> {
    const result = await this.replay.submitHitl(requestId, payload);
    if (this.closed) return result;
    if (this.pending !== requestId) {
      return { status: 409, conflict: true, body: null };
    }
    this.responses.set(requestId, payload);
    // Deliver the confirmation after the submitting call has returned.
    queueMicrotask(() => {
      if (!this.closed && this.pending === requestId) this.useRecordedResponse();
    });
    return result;
  }

  cancelRun: AvrelTransport["cancelRun"] = async (runId, reason) => {
    this.pause();
    await this.replay.cancelRun(runId, reason);
  };
  steerRun: AvrelTransport["steerRun"] = (runId, instruction) =>
    this.replay.steerRun(runId, instruction);

  reconnect(): void {
    if (this.status === "reconnecting") {
      this.clear();
      this.finishReconnect(true);
    }
  }

  close(): void {
    this.clear();
    this.closed = true;
    this.replay.close();
  }
  getStatus: AvrelTransport["getStatus"] = () => this.replay.getStatus();
  getLastEventId: AvrelTransport["getLastEventId"] = () => this.replay.getLastEventId();
}
