"use client";

import {
  isConflictError,
  useAvrelContext,
  useAvrelSelector,
  type AvrelStoreState,
  type HitlRequestState,
  type HitlSubmission,
  type HitlSubmitPayload,
} from "@avrel/adapters";
import { useCallback, useRef } from "react";

/** Latest run of the selected thread: explicit run, active run, then most recent root run. */
export function resolveRunId(
  state: AvrelStoreState,
  threadId: string,
  runId?: string,
): string | null {
  if (runId !== undefined) return runId;
  const thread = state.threads[threadId];
  if (!thread) return null;
  if (thread.activeRunId && state.runs[thread.activeRunId]) return thread.activeRunId;
  for (let i = thread.runIds.length - 1; i >= 0; i--) {
    const id = thread.runIds[i];
    if (id !== undefined && state.runs[id]) return id;
  }
  return null;
}

export interface ConnectedScope {
  threadId?: string;
  runId?: string;
}

/** Memoize a derived selection by comparing its underlying inputs. */
export function useDerivedSelector<T>(
  deps: (state: AvrelStoreState, threadId: string) => readonly unknown[],
  derive: (state: AvrelStoreState, threadId: string) => T,
): T {
  const { threadId } = useAvrelContext();
  const cache = useRef<{ deps: readonly unknown[]; value: T } | null>(null);
  const latest = useRef({ deps, derive });
  // The selector is recreated every render; use the current functions for this render.
  latest.current = { deps, derive };
  const select = useCallback(
    (state: AvrelStoreState): T => {
      const current = latest.current;
      const next = [threadId, ...current.deps(state, threadId)];
      const previous = cache.current;
      if (
        previous &&
        previous.deps.length === next.length &&
        previous.deps.every((item, index) => Object.is(item, next[index]))
      ) {
        return previous.value;
      }
      const value = current.derive(state, threadId);
      cache.current = { deps: next, value };
      return value;
    },
    [threadId],
  );
  return useAvrelSelector(select);
}

export function last<T>(items: readonly T[]): T | undefined {
  return items[items.length - 1];
}

export function useConnectedHitl(
  requestId: string | undefined,
  kinds: readonly HitlRequestState["kind"][],
  scope: ConnectedScope = {},
  predicate?: (request: HitlRequestState) => boolean,
) {
  const { store, transport, onError } = useAvrelContext();
  const { threadId: threadOverride, runId } = scope;
  const kindKey = kinds.join(",");
  const find = (state: AvrelStoreState, contextThread: string): HitlRequestState | undefined => {
    const tid = threadOverride ?? contextThread;
    const matches = (h: HitlRequestState) => kinds.includes(h.kind) && (!predicate || predicate(h));
    if (requestId !== undefined) {
      const h = state.hitlRequests[requestId];
      return h && matches(h) ? h : undefined;
    }
    const candidates = Object.values(state.hitlRequests).filter(
      (h) => h.threadId === tid && (runId === undefined || h.runId === runId) && matches(h),
    );
    // Prefer the oldest unanswered request so a queue is handled in arrival order.
    const pending = candidates.find(
      (h) => h.status === "pending" && h.submissionState !== "resolved",
    );
    return pending ?? last(candidates);
  };
  const request = useDerivedSelector(
    (state, tid) => [find(state, tid), requestId, kindKey, threadOverride, runId],
    (state, tid) => find(state, tid),
  );

  const id = request?.id;
  const respond = useCallback(
    async (payload: HitlSubmitPayload): Promise<void> => {
      if (!id) throw new Error("This request is no longer available.");
      if (!store.setHitlSubmitting(id, payload as HitlSubmission)) {
        throw new Error("This request has already been submitted or resolved.");
      }
      if (!transport) return;
      try {
        const result = await transport.submitHitl(id, payload);
        if (result.conflict) store.setHitlConflict(id);
      } catch (error) {
        if (isConflictError(error)) {
          store.setHitlConflict(id);
          return;
        }
        const message = error instanceof Error ? error.message : "Unable to submit your response.";
        store.setHitlError(id, message);
        onError?.({ message });
        throw error instanceof Error ? error : new Error(message);
      }
    },
    [id, store, transport, onError],
  );

  return { request, respond };
}

export function hitlSubmissionState(
  request: HitlRequestState,
): "idle" | "submitting" | "resolved" | "error" {
  if (request.status === "resolved") return "resolved";
  return request.submissionState;
}

export function hitlDecision(request: HitlRequestState) {
  return request.decision ?? request.submission?.decision ?? null;
}
