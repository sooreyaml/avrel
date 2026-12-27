import type { AvrelEventType } from "../src/index.js";

export const ULID_A = "01JGZ0Q4Y8V3K2M5N6P7Q8R9SA";
export const UUID_V7 = "0190a5d2-7c3e-7b3a-9c1d-2f3e4a5b6c7d";
export const TS = "2026-12-27T01:00:00.000Z";

/** Valid payload for each of the 15 canonical events (required + representative optional fields). */
export const VALID_PAYLOADS: Record<AvrelEventType, Record<string, unknown>> = {
  "run.start": {
    input_message_id: "msg_user_1",
    model: "reference",
    connectors: [{ id: "github", name: "GitHub", status: "connected", latency_ms: 12 }],
    metadata: { scenario: "test" },
  },
  "run.end": {
    status: "completed",
    usage: { input_tokens: 10, output_tokens: 20, latency_ms: 300 },
  },
  "run.error": {
    code: "upstream_timeout",
    message: "Timed out",
    recoverable: true,
    details: { attempt: 2 },
  },
  "text.delta": { message_id: "msg_a", delta: "Hello", index: 0 },
  "reasoning.delta": { block_id: "rsn_1", delta: "Thinking", status: "thinking", duration_ms: 5 },
  "tool.call": {
    call_id: "call_1",
    name: "search",
    args: { q: "avrel" },
    status: "running",
    started_at: TS,
  },
  "tool.result": { call_id: "call_1", output: { hits: 3 }, is_error: false, duration_ms: 42 },
  "plan.update": {
    plan_id: "plan_1",
    steps: [
      { id: "s1", title: "One", status: "done" },
      { id: "s2", title: "Two", status: "active", detail: "working" },
    ],
  },
  "subagent.status": {
    subagent_id: "sub_1",
    name: "Researcher",
    status: "running",
    child_run_id: "run_child",
    summary: "Searching",
  },
  "hitl.approval_request": {
    request_id: "hitl_1",
    call_id: "call_2",
    tool_name: "github.push",
    title: "Push?",
    description: "Push commit",
    args: { branch: "main" },
    editable_fields: ["branch"],
    draft: { kind: "code_diff", content: "--- a\n+++ b\n" },
    expires_at: TS,
  },
  "hitl.question_request": {
    request_id: "hitl_2",
    kind: "form",
    title: "Details",
    description: "Fill in",
    questions: [
      {
        id: "q1",
        prompt: "Pick",
        kind: "single",
        options: [{ id: "a", label: "A" }],
        allow_other: true,
        required: true,
      },
    ],
    schema: {
      type: "object",
      properties: {
        name: { type: "string", minLength: 1 },
        tags: { type: "array", items: { type: "string", enum: ["x"] } },
        email: { type: "string", format: "email", default: null },
      },
      required: ["name"],
    },
    expires_at: TS,
  },
  "hitl.response": {
    request_id: "hitl_1",
    decision: "edited",
    edited_args: { branch: "dev" },
    answers: { q1: "a" },
    actor: "user",
  },
  "artifact.open": {
    artifact_id: "art_1",
    kind: "diff",
    title: "Patch",
    language: "diff",
    content: "",
    filename: "a.diff",
  },
  "artifact.delta": { artifact_id: "art_1", delta: "+line\n", patch_mode: "append" },
  "citation.add": {
    citation_id: "cit_1",
    message_id: "msg_a",
    index: 1,
    source_url: "https://example.com",
    title: "Example",
    snippet: "Snippet",
    span: { start: 0, end: 4 },
  },
};

/** Payload mutations that must be rejected, per event type. */
export const MALFORMED_PAYLOADS: Record<AvrelEventType, Record<string, unknown>[]> = {
  "run.start": [
    {},
    { input_message_id: "" },
    { input_message_id: 3 },
    { input_message_id: "m", connectors: [{ id: "c", status: "broken" }] },
    { input_message_id: "m", metadata: [] },
  ],
  "run.end": [
    {},
    { status: "failed" },
    { status: "completed", usage: { input_tokens: -1 } },
    { status: "completed", usage: { input_tokens: 1.5 } },
  ],
  "run.error": [
    { code: "x", message: "m" },
    { code: "x", message: "m", recoverable: "yes" },
    { code: "", message: "m", recoverable: true },
  ],
  "text.delta": [
    { message_id: "m" },
    { delta: "x" },
    { message_id: "m", delta: 1 },
    { message_id: "m", delta: "x", index: -1 },
  ],
  "reasoning.delta": [
    { block_id: "b" },
    { block_id: "b", delta: "d", status: "paused" },
    { block_id: "b", delta: "d", duration_ms: -1 },
  ],
  "tool.call": [
    { call_id: "c", name: "n", args: {}, status: "done" },
    { call_id: "c", name: "n", args: ["a"], status: "running" },
    { call_id: "c", name: "n", args: 4, status: "running" },
    { call_id: "c", name: "n", args: {}, status: "running", started_at: "yesterday" },
  ],
  "tool.result": [
    { call_id: "c", is_error: false },
    { call_id: "c", output: 1 },
    { call_id: "c", output: 1, is_error: 0 },
  ],
  "plan.update": [
    { plan_id: "p" },
    { plan_id: "p", steps: [{ id: "s", title: "t", status: "blocked" }] },
    { plan_id: "p", steps: {} },
  ],
  "subagent.status": [
    { subagent_id: "s", name: "n", status: "running" },
    { subagent_id: "s", name: "n", status: "queued", child_run_id: "r" },
  ],
  "hitl.approval_request": [
    { request_id: "r", tool_name: "t" },
    { request_id: "r", tool_name: "t", args: "not-an-object" },
    { request_id: "r", tool_name: "t", args: {}, draft: { kind: "pdf", content: "" } },
    { request_id: "r", tool_name: "t", args: {}, editable_fields: "branch" },
  ],
  "hitl.question_request": [
    { request_id: "r", kind: "form" },
    { request_id: "r", kind: "dropdown", title: "t" },
    {
      request_id: "r",
      kind: "form",
      title: "t",
      schema: { properties: { a: { type: "object" } } },
    },
    { request_id: "r", kind: "single", title: "t", questions: [{ id: "q" }] },
  ],
  "hitl.response": [
    { request_id: "r" },
    { request_id: "r", decision: "skipped" },
    { request_id: "r", decision: "edited", edited_args: [] },
  ],
  "artifact.open": [
    { artifact_id: "a", kind: "code" },
    { artifact_id: "a", kind: "pdf", title: "t" },
  ],
  "artifact.delta": [{ artifact_id: "a" }, { artifact_id: "a", delta: "d", patch_mode: "prepend" }],
  "citation.add": [
    { citation_id: "c", message_id: "m", source_url: "u", title: "t", snippet: "s" },
    { citation_id: "c", message_id: "m", index: -1, source_url: "u", title: "t", snippet: "s" },
    {
      citation_id: "c",
      message_id: "m",
      index: 1,
      source_url: "u",
      title: "t",
      snippet: "s",
      span: { start: 0 },
    },
  ],
};

export function envelope(
  type: string,
  payload: unknown,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    v: 1,
    event_id: ULID_A,
    seq: 1,
    ts: TS,
    thread_id: "thr_1",
    run_id: "run_1",
    type,
    payload,
    ...overrides,
  };
}
