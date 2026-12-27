"use client";

import { useCallback, useRef, useSyncExternalStore } from "react";

import type {
  ArtifactState,
  AvrelStoreState,
  CitationState,
  HitlRequestState,
  MessageState,
  PlanState,
  ReasoningBlockState,
  RunState,
  SubagentState,
  ToolCallState,
  TransportStatus,
} from "../store/state.js";
import type { AvrelStore } from "../store/store.js";
import { useAvrelContext } from "./context.js";

function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) if (!Object.is(a[i], b[i])) return false;
    return true;
  }
  return false;
}

/**
 * Subscribe to a derived slice of the store. The previous selection is reused when it is
 * shallow-equal (arrays compared element-wise by reference), so unrelated updates such as
 * `text.delta` do not re-render tool/plan/artifact subscribers (FR-ADP-02).
 */
export function useAvrelSelector<T>(
  selector: (state: AvrelStoreState) => T,
  storeOverride?: AvrelStore,
): T {
  const ctx = useAvrelContext();
  const store = storeOverride ?? ctx.store;
  const cache = useRef<{ state: AvrelStoreState; value: T } | null>(null);

  const getSnapshot = useCallback((): T => {
    const state = store.getSnapshot();
    const cached = cache.current;
    if (cached && cached.state === state) return cached.value;
    const next = selector(state);
    if (cached && shallowEqual(cached.value, next)) {
      cache.current = { state, value: cached.value };
      return cached.value;
    }
    cache.current = { state, value: next };
    return next;
  }, [store, selector]);

  const getServerSnapshot = useCallback(
    (): T => selector(store.getServerSnapshot()),
    [store, selector],
  );

  return useSyncExternalStore(store.subscribe, getSnapshot, getServerSnapshot);
}

const EMPTY: readonly never[] = [];

function pick<T>(record: Record<string, T>, ids: readonly string[] | undefined): T[] {
  if (!ids || ids.length === 0) return EMPTY as unknown as T[];
  const out: T[] = [];
  for (const id of ids) {
    const item = record[id];
    if (item !== undefined) out.push(item);
  }
  return out;
}

/** Messages of a thread in order. */
export function useAvrelMessages(threadId: string): MessageState[] {
  const selector = useCallback(
    (s: AvrelStoreState) => pick(s.messages, s.messageOrderByThread[threadId]),
    [threadId],
  );
  return useAvrelSelector(selector);
}

/** Tool calls of a run in order. */
export function useAvrelTools(runId: string): ToolCallState[] {
  const selector = useCallback(
    (s: AvrelStoreState) => pick(s.toolCalls, s.runs[runId]?.toolCallIds),
    [runId],
  );
  return useAvrelSelector(selector);
}

export function useAvrelReasoning(runId: string): ReasoningBlockState[] {
  const selector = useCallback(
    (s: AvrelStoreState) => pick(s.reasoningBlocks, s.runs[runId]?.reasoningBlockIds),
    [runId],
  );
  return useAvrelSelector(selector);
}

/** Plans of a run (usually one). */
export function useAvrelPlan(runId: string): PlanState[] {
  const selector = useCallback(
    (s: AvrelStoreState) => pick(s.plans, s.runs[runId]?.planIds),
    [runId],
  );
  return useAvrelSelector(selector);
}

export function useAvrelSubagents(runId: string): SubagentState[] {
  const selector = useCallback(
    (s: AvrelStoreState) => pick(s.subagents, s.runs[runId]?.subagentIds),
    [runId],
  );
  return useAvrelSelector(selector);
}

/** HITL requests of a run in order. */
export function useAvrelHitl(runId: string): HitlRequestState[] {
  const selector = useCallback(
    (s: AvrelStoreState) => pick(s.hitlRequests, s.runs[runId]?.hitlRequestIds),
    [runId],
  );
  return useAvrelSelector(selector);
}

/** Artifacts of a thread in order. */
export function useAvrelArtifacts(threadId: string): ArtifactState[] {
  const selector = useCallback(
    (s: AvrelStoreState) => pick(s.artifacts, s.artifactOrderByThread[threadId]),
    [threadId],
  );
  return useAvrelSelector(selector);
}

/** Citations attached to a message, sorted by citation index. */
export function useAvrelCitations(messageId: string): CitationState[] {
  const selector = useCallback(
    (s: AvrelStoreState) => {
      const ids = s.messages[messageId]?.citationIds;
      const list = pick(s.citations, ids);
      return list === (EMPTY as unknown as CitationState[])
        ? list
        : [...list].sort((a, b) => a.index - b.index);
    },
    [messageId],
  );
  return useAvrelSelector(selector);
}

export function useAvrelRun(runId: string): RunState | undefined {
  const selector = useCallback((s: AvrelStoreState) => s.runs[runId], [runId]);
  return useAvrelSelector(selector);
}

export function useAvrelTransportStatus(): TransportStatus {
  const selector = useCallback((s: AvrelStoreState) => s.transportStatus, []);
  return useAvrelSelector(selector);
}
