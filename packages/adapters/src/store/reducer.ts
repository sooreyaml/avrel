import type { AvrelEvent, AvrelEventOfType } from "@avrel/protocol";

import { LruSet } from "./lru.js";
import {
  createRunState,
  createThreadState,
  DEFAULT_SEEN_EVENT_IDS_CAPACITY,
  type ArtifactState,
  type AvrelStoreState,
  type HitlRequestState,
  type MessageState,
  type RunState,
  type ThreadState,
  type ToolCallState,
} from "./state.js";

export interface ReducerOptions {
  seenEventIdsCapacity?: number;
}

export type ReduceOutcome = "applied" | "duplicate" | "gap";

export interface ReduceResult {
  state: AvrelStoreState;
  outcome: ReduceOutcome;
}

function appendUnique(list: readonly string[], id: string): string[] {
  return list.includes(id) ? (list as string[]) : [...list, id];
}

function isTerminal(status: RunState["status"]): boolean {
  return status === "completed" || status === "cancelled" || status === "error";
}

/** Mutable working copy used while applying a single event. */
interface Draft {
  s: AvrelStoreState;
  threadId: string;
  runId: string;
}

function thread(d: Draft): ThreadState {
  const existing = d.s.threads[d.threadId];
  if (existing) return existing;
  const created = createThreadState(d.threadId);
  d.s.threads = { ...d.s.threads, [d.threadId]: created };
  d.s.threadOrder = [...d.s.threadOrder, d.threadId];
  d.s.messageOrderByThread = { ...d.s.messageOrderByThread, [d.threadId]: [] };
  d.s.runOrderByThread = { ...d.s.runOrderByThread, [d.threadId]: [] };
  d.s.artifactOrderByThread = { ...d.s.artifactOrderByThread, [d.threadId]: [] };
  return created;
}

function putThread(d: Draft, next: ThreadState): void {
  d.s.threads = { ...d.s.threads, [next.id]: next };
}

function run(d: Draft, runId = d.runId, parentRunId: string | null = null): RunState {
  const existing = d.s.runs[runId];
  if (existing) return existing;
  const created = createRunState(runId, d.threadId, parentRunId);
  d.s.runs = { ...d.s.runs, [runId]: created };
  const t = thread(d);
  d.s.runOrderByThread = {
    ...d.s.runOrderByThread,
    [d.threadId]: appendUnique(d.s.runOrderByThread[d.threadId] as string[], runId),
  };
  if (parentRunId === null) {
    putThread(d, { ...t, runIds: appendUnique(t.runIds, runId) });
  } else {
    const parent = run(d, parentRunId);
    putRun(d, { ...parent, childRunIds: appendUnique(parent.childRunIds, runId) });
  }
  return created;
}

function putRun(d: Draft, next: RunState): void {
  d.s.runs = { ...d.s.runs, [next.id]: next };
}

function updateRun(d: Draft, patch: Partial<RunState>, runId = d.runId): RunState {
  const next = { ...run(d, runId), ...patch };
  putRun(d, next);
  return next;
}

function addMessage(d: Draft, message: MessageState, ownerRunId: string): void {
  const isNew = d.s.messages[message.id] === undefined;
  d.s.messages = { ...d.s.messages, [message.id]: message };
  if (!isNew) return;
  const t = thread(d);
  const order = appendUnique(d.s.messageOrderByThread[d.threadId] as string[], message.id);
  d.s.messageOrderByThread = { ...d.s.messageOrderByThread, [d.threadId]: order };
  putThread(d, { ...t, messageIds: order });
  const r = run(d, ownerRunId);
  putRun(d, { ...r, messageIds: appendUnique(r.messageIds, message.id) });
}

function collapseReasoning(d: Draft, runId: string): void {
  const r = d.s.runs[runId];
  if (!r) return;
  let changed = false;
  const blocks = { ...d.s.reasoningBlocks };
  for (const id of r.reasoningBlockIds) {
    const block = blocks[id];
    if (block && !block.collapsed) {
      blocks[id] = { ...block, collapsed: true };
      changed = true;
    }
  }
  if (changed) d.s.reasoningBlocks = blocks;
}

function parseArgs(
  args: Record<string, unknown> | string,
): Pick<ToolCallState, "args" | "argsText" | "argsState"> {
  if (typeof args !== "string") {
    return { args, argsText: JSON.stringify(args), argsState: "parsed" };
  }
  try {
    const parsed: unknown = JSON.parse(args);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return { args: parsed as Record<string, unknown>, argsText: args, argsState: "parsed" };
    }
  } catch {
    // partial or malformed streamed JSON; fall through
  }
  return { args: null, argsText: args, argsState: "streaming" };
}

function sealRun(d: Draft, runId: string, ts: string): void {
  const r = run(d, runId);
  const messages = { ...d.s.messages };
  for (const id of r.messageIds) {
    const m = messages[id];
    if (m && m.status === "streaming") messages[id] = { ...m, status: "complete" };
  }
  d.s.messages = messages;
  const artifacts = { ...d.s.artifacts };
  for (const id of r.artifactIds) {
    const a = artifacts[id];
    if (a && a.status === "streaming") artifacts[id] = { ...a, status: "complete" };
  }
  d.s.artifacts = artifacts;
  const blocks = { ...d.s.reasoningBlocks };
  for (const id of r.reasoningBlockIds) {
    const b = blocks[id];
    if (b && b.status === "thinking") blocks[id] = { ...b, status: "done", collapsed: true };
  }
  d.s.reasoningBlocks = blocks;
  // Any HITL gate still open when the run ends can no longer be answered.
  const hitl = { ...d.s.hitlRequests };
  for (const id of r.hitlRequestIds) {
    const h = hitl[id];
    if (h && h.status === "pending") {
      hitl[id] = { ...h, status: "resolved", submissionState: "resolved" };
    }
  }
  d.s.hitlRequests = hitl;
  void ts;
}

function resumeIfAwaiting(d: Draft, runId: string): void {
  const r = run(d, runId);
  if (r.status !== "awaiting_input") return;
  const stillPending = r.hitlRequestIds.some((id) => d.s.hitlRequests[id]?.status === "pending");
  if (!stillPending) putRun(d, { ...r, status: "running" });
}

type Handler<T extends AvrelEvent["type"]> = (d: Draft, event: AvrelEventOfType<T>) => void;

const handlers: { [T in AvrelEvent["type"]]: Handler<T> } = {
  "run.start": (d, e) => {
    const parent = e.parent_run_id ?? null;
    run(d, e.run_id, parent);
    const p = e.payload;
    updateRun(d, {
      status: "running",
      parentRunId: parent,
      inputMessageId: p.input_message_id,
      model: p.model ?? null,
      connectors: p.connectors ?? [],
      metadata: p.metadata ?? null,
      error: null,
      startedAt: e.ts,
    });
    if (parent === null) {
      const t = thread(d);
      putThread(d, { ...t, activeRunId: e.run_id });
      if (d.s.messages[p.input_message_id] === undefined) {
        addMessage(
          d,
          {
            id: p.input_message_id,
            threadId: d.threadId,
            runId: e.run_id,
            role: "user",
            content: "",
            status: "complete",
            citationIds: [],
            createdAt: e.ts,
          },
          e.run_id,
        );
      }
    }
  },

  "run.end": (d, e) => {
    const status = e.payload.status;
    sealRun(d, e.run_id, e.ts);
    updateRun(d, {
      status: status === "cancelled" ? "cancelled" : "completed",
      usage: e.payload.usage ?? null,
      endedAt: e.ts,
    });
    const t = thread(d);
    if (t.activeRunId === e.run_id) putThread(d, { ...t, activeRunId: null });
  },

  "run.error": (d, e) => {
    const p = e.payload;
    sealRun(d, e.run_id, e.ts);
    updateRun(d, {
      status: "error",
      error: {
        code: p.code,
        message: p.message,
        recoverable: p.recoverable,
        ...(p.details !== undefined ? { details: p.details } : {}),
      },
      endedAt: e.ts,
    });
    const t = thread(d);
    if (t.activeRunId === e.run_id) putThread(d, { ...t, activeRunId: null });
  },

  "text.delta": (d, e) => {
    const p = e.payload;
    const existing = d.s.messages[p.message_id];
    const base: MessageState = existing ?? {
      id: p.message_id,
      threadId: d.threadId,
      runId: e.run_id,
      role: "assistant",
      content: "",
      status: "streaming",
      citationIds: [],
      createdAt: e.ts,
    };
    addMessage(d, { ...base, content: base.content + p.delta, status: "streaming" }, e.run_id);
    collapseReasoning(d, e.run_id);
    run(d);
  },

  "reasoning.delta": (d, e) => {
    const p = e.payload;
    const existing = d.s.reasoningBlocks[p.block_id];
    const status = p.status ?? existing?.status ?? "thinking";
    d.s.reasoningBlocks = {
      ...d.s.reasoningBlocks,
      [p.block_id]: {
        id: p.block_id,
        runId: e.run_id,
        threadId: d.threadId,
        text: (existing?.text ?? "") + p.delta,
        status,
        collapsed: status === "done" ? true : (existing?.collapsed ?? false),
        durationMs: p.duration_ms ?? existing?.durationMs ?? null,
      },
    };
    if (!existing) {
      const r = run(d);
      putRun(d, { ...r, reasoningBlockIds: appendUnique(r.reasoningBlockIds, p.block_id) });
    }
  },

  "tool.call": (d, e) => {
    const p = e.payload;
    const existing = d.s.toolCalls[p.call_id];
    const parsed = parseArgs(p.args);
    // Never regress a finished call back to pending/running (late or replayed upserts).
    const finished = existing?.status === "done" || existing?.status === "error";
    const next: ToolCallState = {
      id: p.call_id,
      runId: existing?.runId ?? e.run_id,
      threadId: d.threadId,
      name: p.name,
      ...parsed,
      status: finished ? existing.status : p.status,
      output: existing?.output,
      isError: existing?.isError ?? false,
      durationMs: existing?.durationMs ?? null,
      startedAt: p.started_at ?? existing?.startedAt ?? null,
    };
    d.s.toolCalls = { ...d.s.toolCalls, [p.call_id]: next };
    if (!existing) {
      const r = run(d);
      putRun(d, { ...r, toolCallIds: appendUnique(r.toolCallIds, p.call_id) });
    }
    collapseReasoning(d, e.run_id);
  },

  "tool.result": (d, e) => {
    const p = e.payload;
    const existing = d.s.toolCalls[p.call_id];
    const base: ToolCallState = existing ?? {
      id: p.call_id,
      runId: e.run_id,
      threadId: d.threadId,
      name: "",
      args: null,
      argsText: "",
      argsState: "parsed",
      status: "running",
      output: undefined,
      isError: false,
      durationMs: null,
      startedAt: null,
    };
    const stillStreaming = base.argsState === "streaming";
    d.s.toolCalls = {
      ...d.s.toolCalls,
      [p.call_id]: {
        ...base,
        status: p.is_error ? "error" : "done",
        output: p.output,
        isError: p.is_error,
        durationMs: p.duration_ms ?? null,
        argsState: stillStreaming ? "malformed" : base.argsState,
      },
    };
    if (!existing) {
      const r = run(d);
      putRun(d, { ...r, toolCallIds: appendUnique(r.toolCallIds, p.call_id) });
    }
  },

  "plan.update": (d, e) => {
    const p = e.payload;
    const existing = d.s.plans[p.plan_id];
    d.s.plans = {
      ...d.s.plans,
      [p.plan_id]: { id: p.plan_id, runId: e.run_id, threadId: d.threadId, steps: p.steps },
    };
    if (!existing) {
      const r = run(d);
      putRun(d, { ...r, planIds: appendUnique(r.planIds, p.plan_id) });
    }
  },

  "subagent.status": (d, e) => {
    const p = e.payload;
    const existing = d.s.subagents[p.subagent_id];
    d.s.subagents = {
      ...d.s.subagents,
      [p.subagent_id]: {
        id: p.subagent_id,
        runId: e.run_id,
        threadId: d.threadId,
        childRunId: p.child_run_id,
        parentRunId: e.parent_run_id ?? null,
        name: p.name,
        status: p.status,
        summary: p.summary ?? existing?.summary ?? null,
      },
    };
    if (!existing) {
      const r = run(d);
      putRun(d, { ...r, subagentIds: appendUnique(r.subagentIds, p.subagent_id) });
    }
    const child = run(d, p.child_run_id, e.run_id);
    if (child.parentRunId === null) {
      putRun(d, { ...child, parentRunId: e.run_id });
      const t = thread(d);
      putThread(d, { ...t, runIds: t.runIds.filter((id) => id !== p.child_run_id) });
      const parent = run(d, e.run_id);
      putRun(d, { ...parent, childRunIds: appendUnique(parent.childRunIds, p.child_run_id) });
    }
  },

  "hitl.approval_request": (d, e) => {
    const p = e.payload;
    openHitl(d, p.request_id, {
      kind: "approval",
      callId: p.call_id ?? null,
      toolName: p.tool_name,
      title: p.title ?? null,
      description: p.description ?? null,
      args: p.args,
      editableFields: p.editable_fields ?? [],
      draft: p.draft ?? null,
      questions: [],
      schema: null,
      expiresAt: p.expires_at ?? null,
    });
  },

  "hitl.question_request": (d, e) => {
    const p = e.payload;
    openHitl(d, p.request_id, {
      kind: p.kind,
      callId: null,
      toolName: null,
      title: p.title,
      description: p.description ?? null,
      args: null,
      editableFields: [],
      draft: null,
      questions: p.questions ?? [],
      schema: p.schema ?? null,
      expiresAt: p.expires_at ?? null,
    });
  },

  "hitl.response": (d, e) => {
    const p = e.payload;
    const existing = d.s.hitlRequests[p.request_id];
    const base: HitlRequestState = existing ?? {
      id: p.request_id,
      runId: e.run_id,
      threadId: d.threadId,
      kind: "approval",
      status: "pending",
      submissionState: "idle",
      submission: null,
      error: null,
      callId: null,
      toolName: null,
      title: null,
      description: null,
      args: null,
      editableFields: [],
      draft: null,
      questions: [],
      schema: null,
      expiresAt: null,
      decision: null,
      editedArgs: null,
      answers: null,
      actor: null,
    };
    d.s.hitlRequests = {
      ...d.s.hitlRequests,
      [p.request_id]: {
        ...base,
        status: "resolved",
        submissionState: "resolved",
        error: null,
        decision: p.decision,
        editedArgs: p.edited_args ?? base.editedArgs,
        answers: p.answers ?? base.answers,
        actor: p.actor ?? null,
      },
    };
    if (!existing) {
      const r = run(d);
      putRun(d, { ...r, hitlRequestIds: appendUnique(r.hitlRequestIds, p.request_id) });
    }
    resumeIfAwaiting(d, existing?.runId ?? e.run_id);
  },

  "artifact.open": (d, e) => {
    const p = e.payload;
    const existing = d.s.artifacts[p.artifact_id];
    const next: ArtifactState = {
      id: p.artifact_id,
      threadId: d.threadId,
      runId: existing?.runId ?? e.run_id,
      kind: p.kind,
      title: p.title,
      language: p.language ?? existing?.language ?? null,
      filename: p.filename ?? existing?.filename ?? null,
      content: p.content ?? existing?.content ?? "",
      status: "streaming",
    };
    d.s.artifacts = { ...d.s.artifacts, [p.artifact_id]: next };
    if (!existing) linkArtifact(d, p.artifact_id, e.run_id);
  },

  "artifact.delta": (d, e) => {
    const p = e.payload;
    const existing = d.s.artifacts[p.artifact_id];
    const base: ArtifactState = existing ?? {
      id: p.artifact_id,
      threadId: d.threadId,
      runId: e.run_id,
      kind: "markdown",
      title: "",
      language: null,
      filename: null,
      content: "",
      status: "streaming",
    };
    const content = p.patch_mode === "replace" ? p.delta : base.content + p.delta;
    d.s.artifacts = {
      ...d.s.artifacts,
      [p.artifact_id]: { ...base, content, status: "streaming" },
    };
    if (!existing) linkArtifact(d, p.artifact_id, e.run_id);
  },

  "citation.add": (d, e) => {
    const p = e.payload;
    const existing = d.s.citations[p.citation_id];
    d.s.citations = {
      ...d.s.citations,
      [p.citation_id]: {
        id: p.citation_id,
        messageId: p.message_id,
        runId: e.run_id,
        threadId: d.threadId,
        index: p.index,
        sourceUrl: p.source_url,
        title: p.title,
        snippet: p.snippet,
        span: p.span ?? null,
      },
    };
    if (!existing) {
      const r = run(d);
      putRun(d, { ...r, citationIds: appendUnique(r.citationIds, p.citation_id) });
    }
    const message = d.s.messages[p.message_id];
    if (message) {
      d.s.messages = {
        ...d.s.messages,
        [message.id]: {
          ...message,
          citationIds: appendUnique(message.citationIds, p.citation_id),
        },
      };
    }
  },
};

function linkArtifact(d: Draft, artifactId: string, runId: string): void {
  const t = thread(d);
  const order = appendUnique(d.s.artifactOrderByThread[d.threadId] as string[], artifactId);
  d.s.artifactOrderByThread = { ...d.s.artifactOrderByThread, [d.threadId]: order };
  putThread(d, { ...t, artifactIds: order });
  const r = run(d, runId);
  putRun(d, { ...r, artifactIds: appendUnique(r.artifactIds, artifactId) });
}

function openHitl(
  d: Draft,
  requestId: string,
  fields: Pick<
    HitlRequestState,
    | "kind"
    | "callId"
    | "toolName"
    | "title"
    | "description"
    | "args"
    | "editableFields"
    | "draft"
    | "questions"
    | "schema"
    | "expiresAt"
  >,
): void {
  const existing = d.s.hitlRequests[requestId];
  if (existing) {
    // Re-announced request (e.g. after resync): refresh descriptive fields, keep resolution state.
    d.s.hitlRequests = { ...d.s.hitlRequests, [requestId]: { ...existing, ...fields } };
    return;
  }
  d.s.hitlRequests = {
    ...d.s.hitlRequests,
    [requestId]: {
      id: requestId,
      runId: d.runId,
      threadId: d.threadId,
      ...fields,
      status: "pending",
      submissionState: "idle",
      submission: null,
      error: null,
      decision: null,
      editedArgs: null,
      answers: null,
      actor: null,
    },
  };
  const r = run(d);
  putRun(d, {
    ...r,
    hitlRequestIds: appendUnique(r.hitlRequestIds, requestId),
    status: isTerminal(r.status) ? r.status : "awaiting_input",
  });
}

function dispatch(d: Draft, event: AvrelEvent): void {
  switch (event.type) {
    case "run.start":
      handlers["run.start"](d, event);
      return;
    case "run.end":
      handlers["run.end"](d, event);
      return;
    case "run.error":
      handlers["run.error"](d, event);
      return;
    case "text.delta":
      handlers["text.delta"](d, event);
      return;
    case "reasoning.delta":
      handlers["reasoning.delta"](d, event);
      return;
    case "tool.call":
      handlers["tool.call"](d, event);
      return;
    case "tool.result":
      handlers["tool.result"](d, event);
      return;
    case "plan.update":
      handlers["plan.update"](d, event);
      return;
    case "subagent.status":
      handlers["subagent.status"](d, event);
      return;
    case "hitl.approval_request":
      handlers["hitl.approval_request"](d, event);
      return;
    case "hitl.question_request":
      handlers["hitl.question_request"](d, event);
      return;
    case "hitl.response":
      handlers["hitl.response"](d, event);
      return;
    case "artifact.open":
      handlers["artifact.open"](d, event);
      return;
    case "artifact.delta":
      handlers["artifact.delta"](d, event);
      return;
    case "citation.add":
      handlers["citation.add"](d, event);
      return;
    default: {
      const exhaustive: never = event;
      throw new Error(`Unhandled Avrel event: ${JSON.stringify(exhaustive)}`);
    }
  }
}

/**
 * Pure, idempotent event reducer (FR-ADP-01).
 *
 * - Drops events whose `seq <= lastSeqByRun[run_id]` or whose `event_id` was already seen for the run.
 * - Records a sequence gap when `seq > lastSeqByRun[run_id] + 1` (the event is still applied).
 * - Handles all 15 canonical event types exhaustively.
 */
export function reduceAvrelEventWithOutcome(
  state: AvrelStoreState,
  event: AvrelEvent,
  options: ReducerOptions = {},
): ReduceResult {
  const runId = event.run_id;
  const lastSeq = state.lastSeqByRun[runId];
  const seen = state.seenEventIdsByRun[runId];
  if ((lastSeq !== undefined && event.seq <= lastSeq) || seen?.has(event.event_id)) {
    return { state, outcome: "duplicate" };
  }

  const expected = (lastSeq ?? 0) + 1;
  const gap = event.seq > expected;

  const d: Draft = { s: { ...state }, threadId: event.thread_id, runId };
  thread(d);
  if (event.parent_run_id !== undefined) {
    const existing = d.s.runs[runId];
    if (!existing) {
      run(d, runId, event.parent_run_id);
    } else if (existing.parentRunId === null) {
      // Child events seen before the parent's subagent.status: adopt the declared parent.
      putRun(d, { ...existing, parentRunId: event.parent_run_id });
      const t = thread(d);
      putThread(d, { ...t, runIds: t.runIds.filter((id) => id !== runId) });
      const parent = run(d, event.parent_run_id);
      putRun(d, { ...parent, childRunIds: appendUnique(parent.childRunIds, runId) });
    }
  }
  dispatch(d, event);

  const capacity = options.seenEventIdsCapacity ?? DEFAULT_SEEN_EVENT_IDS_CAPACITY;
  const nextSeen = (seen ?? new LruSet(capacity)).add(event.event_id);
  d.s.seenEventIdsByRun = { ...d.s.seenEventIdsByRun, [runId]: nextSeen };
  d.s.lastSeqByRun = { ...d.s.lastSeqByRun, [runId]: event.seq };
  d.s.lastEventIdByRun = { ...d.s.lastEventIdByRun, [runId]: event.event_id };
  d.s.lastEventId = event.event_id;
  if (gap) {
    d.s.sequenceGaps = [
      ...d.s.sequenceGaps,
      {
        runId,
        expectedSeq: expected,
        receivedSeq: event.seq,
        lastEventId: state.lastEventIdByRun[runId] ?? null,
      },
    ];
  }
  return { state: d.s, outcome: gap ? "gap" : "applied" };
}

/** Pure reducer returning the next state (same reference when the event is a duplicate). */
export function reduceAvrelEvent(
  state: AvrelStoreState,
  event: AvrelEvent,
  options: ReducerOptions = {},
): AvrelStoreState {
  return reduceAvrelEventWithOutcome(state, event, options).state;
}

/** Reduce a sequence of events in order. */
export function reduceAvrelEvents(
  state: AvrelStoreState,
  events: Iterable<AvrelEvent>,
  options: ReducerOptions = {},
): AvrelStoreState {
  let next = state;
  for (const event of events) next = reduceAvrelEvent(next, event, options);
  return next;
}
