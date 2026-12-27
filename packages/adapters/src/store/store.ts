import type { AvrelEvent } from "@avrel/protocol";

import { reduceAvrelEventWithOutcome, type ReduceOutcome } from "./reducer.js";
import {
  createInitialState,
  createRunState,
  createThreadState,
  type AvrelStoreState,
  type HitlRequestState,
  type HitlSubmission,
  type SequenceGap,
  type TransportStatus,
} from "./state.js";

export type StoreListener = () => void;

export interface AvrelStoreOptions {
  /** Initial state (defaults to an empty normalized state). */
  initialState?: AvrelStoreState;
  /** Bounded `seenEventIds` LRU capacity per run (default 2,000). */
  seenEventIdsCapacity?: number;
  /** Called when an event arrives with `seq > lastSeqByRun[run_id] + 1` (soft resync hook). */
  onSequenceGap?: (gap: SequenceGap) => void;
}

export interface HitlFailure {
  /** HTTP status or protocol error code, when known. */
  status?: number;
  message: string;
}

export interface AvrelStore {
  subscribe(listener: StoreListener): () => void;
  getSnapshot(): AvrelStoreState;
  getServerSnapshot(): AvrelStoreState;
  /** Apply one validated event. Returns how it was handled. */
  applyEvent(event: AvrelEvent): ReduceOutcome;
  applyEvents(events: Iterable<AvrelEvent>): void;
  /** Optimistically lock a HITL request (`idle`/`error` -> `submitting`). Returns false if locked/resolved. */
  setHitlSubmitting(requestId: string, submission?: HitlSubmission): boolean;
  /** Roll back an optimistic lock after a non-409 failure (`submitting` -> `error`). */
  setHitlError(requestId: string, message: string): void;
  /** Reconcile a `409 Conflict`: another tab/client already resolved the gate (`-> resolved`). */
  setHitlConflict(requestId: string): void;
  /** Record a locally sent user message so it renders before `run.start` echoes it. */
  addUserMessage(threadId: string, messageId: string, content: string): void;
  /** Record a steering instruction on a run. */
  addSteering(runId: string, instruction: string): void;
  setTransportStatus(status: TransportStatus): void;
  /** Drop all thread data but keep the store instance and listeners. */
  reset(): void;
}

function shallowCloneState(state: AvrelStoreState): AvrelStoreState {
  return { ...state };
}

export function createAvrelStore(options: AvrelStoreOptions = {}): AvrelStore {
  const initial = options.initialState ?? createInitialState();
  let state = initial;
  const listeners = new Set<StoreListener>();

  const emit = (): void => {
    for (const listener of [...listeners]) listener();
  };

  const set = (next: AvrelStoreState): void => {
    if (next === state) return;
    state = next;
    emit();
  };

  const updateHitl = (
    requestId: string,
    fn: (hitl: HitlRequestState) => HitlRequestState,
  ): boolean => {
    const existing = state.hitlRequests[requestId];
    if (!existing) return false;
    const next = fn(existing);
    if (next === existing) return false;
    set({ ...state, hitlRequests: { ...state.hitlRequests, [requestId]: next } });
    return true;
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => state,
    getServerSnapshot: () => initial,

    applyEvent(event) {
      const reducerOptions =
        options.seenEventIdsCapacity !== undefined
          ? { seenEventIdsCapacity: options.seenEventIdsCapacity }
          : {};
      const result = reduceAvrelEventWithOutcome(state, event, reducerOptions);
      set(result.state);
      if (result.outcome === "gap") {
        const gap = result.state.sequenceGaps[result.state.sequenceGaps.length - 1];
        if (gap) options.onSequenceGap?.(gap);
      }
      return result.outcome;
    },

    applyEvents(events) {
      for (const event of events) this.applyEvent(event);
    },

    setHitlSubmitting(requestId, submission) {
      const existing = state.hitlRequests[requestId];
      if (!existing) return false;
      if (existing.status === "resolved") return false;
      if (existing.submissionState === "submitting" || existing.submissionState === "resolved") {
        return false;
      }
      return updateHitl(requestId, (h) => ({
        ...h,
        submissionState: "submitting",
        submission: submission ?? h.submission,
        error: null,
      }));
    },

    setHitlError(requestId, message) {
      updateHitl(requestId, (h) =>
        h.status === "resolved" || h.submissionState !== "submitting"
          ? h
          : { ...h, submissionState: "error", error: message },
      );
    },

    setHitlConflict(requestId) {
      updateHitl(requestId, (h) =>
        h.status === "resolved" && h.submissionState === "resolved"
          ? h
          : { ...h, status: "resolved", submissionState: "resolved", error: null },
      );
      const hitl = state.hitlRequests[requestId];
      const r = hitl ? state.runs[hitl.runId] : undefined;
      if (hitl && r && r.status === "awaiting_input") {
        const pending = r.hitlRequestIds.some((id) => state.hitlRequests[id]?.status === "pending");
        if (!pending)
          set({ ...state, runs: { ...state.runs, [r.id]: { ...r, status: "running" } } });
      }
    },

    addUserMessage(threadId, messageId, content) {
      if (state.messages[messageId]) return;
      const next = shallowCloneState(state);
      const thread = next.threads[threadId] ?? createThreadState(threadId);
      const order = [...(next.messageOrderByThread[threadId] ?? []), messageId];
      next.messages = {
        ...next.messages,
        [messageId]: {
          id: messageId,
          threadId,
          runId: null,
          role: "user",
          content,
          status: "complete",
          citationIds: [],
          createdAt: null,
        },
      };
      next.threads = {
        ...next.threads,
        [threadId]: { ...thread, messageIds: order },
      };
      next.messageOrderByThread = { ...next.messageOrderByThread, [threadId]: order };
      if (!state.threads[threadId]) {
        next.threadOrder = [...next.threadOrder, threadId];
        next.runOrderByThread = { ...next.runOrderByThread, [threadId]: [] };
        next.artifactOrderByThread = { ...next.artifactOrderByThread, [threadId]: [] };
      }
      set(next);
    },

    addSteering(runId, instruction) {
      const r = state.runs[runId] ?? createRunState(runId, "", null);
      set({
        ...state,
        runs: { ...state.runs, [runId]: { ...r, steering: [...r.steering, instruction] } },
      });
    },

    setTransportStatus(status) {
      if (state.transportStatus === status) return;
      set({ ...state, transportStatus: status });
    },

    reset() {
      set({ ...createInitialState(), transportStatus: state.transportStatus });
    },
  };
}
