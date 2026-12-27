import type {
  ConnectorHealth,
  DraftPayload,
  JsonSchemaSubset,
  PlanStep,
  QuestionItem,
  RunUsage,
} from "@avrel/protocol";

import type { LruSet } from "./lru.js";

/** Run lifecycle status as tracked by the client store. */
export type AvrelRunStatus =
  "pending" | "running" | "awaiting_input" | "completed" | "cancelled" | "error";

export interface AvrelRunError {
  code: string;
  message: string;
  recoverable: boolean;
  details?: Record<string, unknown>;
}

export interface ThreadState {
  id: string;
  /** Root run ids (no `parent_run_id`) in arrival order. */
  runIds: string[];
  messageIds: string[];
  artifactIds: string[];
  activeRunId: string | null;
}

export interface RunState {
  id: string;
  threadId: string;
  parentRunId: string | null;
  status: AvrelRunStatus;
  inputMessageId: string | null;
  model: string | null;
  connectors: ConnectorHealth[];
  metadata: Record<string, unknown> | null;
  usage: RunUsage | null;
  error: AvrelRunError | null;
  startedAt: string | null;
  endedAt: string | null;
  messageIds: string[];
  toolCallIds: string[];
  reasoningBlockIds: string[];
  planIds: string[];
  subagentIds: string[];
  hitlRequestIds: string[];
  artifactIds: string[];
  citationIds: string[];
  childRunIds: string[];
  /** Mid-run steering instructions accepted by the client (local echo). */
  steering: string[];
}

export interface MessageState {
  id: string;
  threadId: string;
  runId: string | null;
  role: "user" | "assistant";
  content: string;
  status: "streaming" | "complete";
  citationIds: string[];
  createdAt: string | null;
}

export type ToolCallStatus = "pending" | "running" | "done" | "error";

export interface ToolCallState {
  id: string;
  runId: string;
  threadId: string;
  name: string;
  /** Parsed arguments when available; `null` while args are partial or malformed JSON. */
  args: Record<string, unknown> | null;
  /** Raw argument text (streamed JSON string, or serialized object). */
  argsText: string;
  /** `streaming` while args arrive as a partial JSON string, `malformed` if never valid JSON. */
  argsState: "parsed" | "streaming" | "malformed";
  status: ToolCallStatus;
  output: unknown;
  isError: boolean;
  durationMs: number | null;
  startedAt: string | null;
}

export interface ReasoningBlockState {
  id: string;
  runId: string;
  threadId: string;
  text: string;
  status: "thinking" | "done";
  collapsed: boolean;
  durationMs: number | null;
}

export interface PlanState {
  id: string;
  runId: string;
  threadId: string;
  steps: PlanStep[];
}

export interface SubagentState {
  id: string;
  runId: string;
  threadId: string;
  childRunId: string;
  parentRunId: string | null;
  name: string;
  status: "spawned" | "running" | "completed" | "failed";
  summary: string | null;
}

export type HitlSubmissionState = "idle" | "submitting" | "resolved" | "error";

export interface HitlSubmission {
  decision: "approved" | "denied" | "edited" | "answered";
  edited_args?: Record<string, unknown>;
  answers?: Record<string, unknown>;
  comment?: string;
}

export interface HitlRequestState {
  id: string;
  runId: string;
  threadId: string;
  kind: "approval" | "single" | "multi" | "stepped" | "form";
  status: "pending" | "resolved";
  submissionState: HitlSubmissionState;
  /** Local optimistic submission, kept until the server echoes `hitl.response`. */
  submission: HitlSubmission | null;
  error: string | null;
  callId: string | null;
  toolName: string | null;
  title: string | null;
  description: string | null;
  args: Record<string, unknown> | null;
  editableFields: string[];
  draft: DraftPayload | null;
  questions: QuestionItem[];
  schema: JsonSchemaSubset | null;
  expiresAt: string | null;
  decision: "approved" | "denied" | "edited" | "answered" | "expired" | null;
  editedArgs: Record<string, unknown> | null;
  answers: Record<string, unknown> | null;
  actor: string | null;
}

export interface ArtifactState {
  id: string;
  threadId: string;
  runId: string;
  kind: "code" | "markdown" | "html" | "diff";
  title: string;
  language: string | null;
  filename: string | null;
  content: string;
  status: "streaming" | "complete";
}

export interface CitationState {
  id: string;
  messageId: string;
  runId: string;
  threadId: string;
  index: number;
  sourceUrl: string;
  title: string;
  snippet: string;
  span: { start: number; end: number } | null;
}

export interface SequenceGap {
  runId: string;
  expectedSeq: number;
  receivedSeq: number;
  lastEventId: string | null;
}

export type TransportStatus =
  "idle" | "connecting" | "open" | "reconnecting" | "degraded" | "closed" | "error";

export interface AvrelStoreState {
  threads: Record<string, ThreadState>;
  runs: Record<string, RunState>;
  messages: Record<string, MessageState>;
  toolCalls: Record<string, ToolCallState>;
  reasoningBlocks: Record<string, ReasoningBlockState>;
  plans: Record<string, PlanState>;
  subagents: Record<string, SubagentState>;
  hitlRequests: Record<string, HitlRequestState>;
  artifacts: Record<string, ArtifactState>;
  citations: Record<string, CitationState>;
  threadOrder: string[];
  messageOrderByThread: Record<string, string[]>;
  runOrderByThread: Record<string, string[]>;
  artifactOrderByThread: Record<string, string[]>;
  lastSeqByRun: Record<string, number>;
  lastEventIdByRun: Record<string, string>;
  seenEventIdsByRun: Record<string, LruSet>;
  /** Most recent event id applied across all runs (thread-level resume cursor). */
  lastEventId: string | null;
  sequenceGaps: SequenceGap[];
  transportStatus: TransportStatus;
}

export interface CreateStateOptions {
  seenEventIdsCapacity?: number;
}

export const DEFAULT_SEEN_EVENT_IDS_CAPACITY = 2000;

/** Empty normalized state. */
export function createInitialState(): AvrelStoreState {
  return {
    threads: {},
    runs: {},
    messages: {},
    toolCalls: {},
    reasoningBlocks: {},
    plans: {},
    subagents: {},
    hitlRequests: {},
    artifacts: {},
    citations: {},
    threadOrder: [],
    messageOrderByThread: {},
    runOrderByThread: {},
    artifactOrderByThread: {},
    lastSeqByRun: {},
    lastEventIdByRun: {},
    seenEventIdsByRun: {},
    lastEventId: null,
    sequenceGaps: [],
    transportStatus: "idle",
  };
}

export function createRunState(id: string, threadId: string, parentRunId: string | null): RunState {
  return {
    id,
    threadId,
    parentRunId,
    status: "pending",
    inputMessageId: null,
    model: null,
    connectors: [],
    metadata: null,
    usage: null,
    error: null,
    startedAt: null,
    endedAt: null,
    messageIds: [],
    toolCallIds: [],
    reasoningBlockIds: [],
    planIds: [],
    subagentIds: [],
    hitlRequestIds: [],
    artifactIds: [],
    citationIds: [],
    childRunIds: [],
    steering: [],
  };
}

export function createThreadState(id: string): ThreadState {
  return { id, runIds: [], messageIds: [], artifactIds: [], activeRunId: null };
}
