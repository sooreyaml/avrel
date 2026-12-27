import type { AvrelEvent, HitlSubmitAction, RunCreateAction } from "@avrel/protocol";

import type { TransportStatus } from "../store/state.js";

export type { TransportStatus };

export type AvrelTransportKind = "sse" | "ws" | "replay";

export interface TransportError {
  message: string;
  status?: number;
  code?: string;
}

export interface TransportHandlers {
  onEvent(event: AvrelEvent): void;
  onStatusChange?(status: TransportStatus): void;
  onError?(error: TransportError): void;
  /** Sequence gap observed by the store; transports may trigger a soft resync. */
  onSequenceGap?(runId: string, lastEventId: string | null): void;
}

export type HitlSubmitPayload = Omit<HitlSubmitAction, "type" | "request_id">;
export type RunCreatePayload = Omit<RunCreateAction, "type">;

export interface HitlSubmitResult {
  status: number;
  /** True when the server responded `409 Conflict` (already resolved elsewhere). */
  conflict: boolean;
  body: unknown;
}

export interface RunCreateResult {
  runId: string;
  threadId: string;
}

/** Common client transport contract implemented by SSE+POST, WebSocket and replay transports. */
export interface AvrelTransport {
  readonly kind: AvrelTransportKind;
  /** Register handlers and (for persistent transports) open the connection. */
  connect(handlers: TransportHandlers): void;
  /** Start a run. Resolves with the new `run_id`. */
  createRun(payload: RunCreatePayload): Promise<RunCreateResult>;
  submitHitl(requestId: string, payload: HitlSubmitPayload): Promise<HitlSubmitResult>;
  cancelRun(runId: string, reason?: string): Promise<void>;
  steerRun(runId: string, instruction: string): Promise<void>;
  /** Force a reconnect that resumes from the last received event id. */
  reconnect(): void;
  /** Resume streaming a specific run (SSE) — no-op for transports that stream per thread. */
  attachRun?(runId: string): void;
  /** Close connections and release timers. */
  close(): void;
  getStatus(): TransportStatus;
  /** Last event id received, used for resume. */
  getLastEventId(): string | null;
}

/** Error thrown for non-2xx HTTP responses from the Avrel API. */
export class AvrelHttpError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, message: string, body: unknown = null) {
    super(message);
    this.name = "AvrelHttpError";
    this.status = status;
    this.body = body;
  }
}

export function isConflictError(error: unknown): boolean {
  return error instanceof AvrelHttpError && error.status === 409;
}
