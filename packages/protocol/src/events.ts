import * as z from "zod/mini";

import { envelopeShape, IdSchema, IsoTimestampSchema, JsonObjectSchema } from "./envelope.js";

const str = z.string();
const optStr = z.optional(str);
const nonNegInt = z.int().check(z.nonnegative());

// ---------------------------------------------------------------------------
// Shared payload value types
// ---------------------------------------------------------------------------

/** Health of an MCP/tool connector reported on `run.start`. */
export const ConnectorHealthSchema = z.strictObject({
  id: IdSchema,
  name: optStr,
  status: z.enum(["connected", "connecting", "degraded", "offline"]),
  latency_ms: z.optional(z.number().check(z.nonnegative())),
  message: optStr,
});

/** Agent-generated outgoing draft reviewed in `DraftReviewCard` (FR-UI-11). */
export const DraftPayloadSchema = z.strictObject({
  kind: z.enum(["email", "message", "code_diff"]),
  content: str,
  subject: optStr,
  recipients: z.optional(z.array(str)),
  language: optStr,
  filename: optStr,
});

export const QuestionOptionSchema = z.strictObject({
  id: IdSchema,
  label: str,
  description: optStr,
});

/** One question in a `QuestionCard` (single/multi select, stepped wizard). */
export const QuestionItemSchema = z.strictObject({
  id: IdSchema,
  prompt: str,
  kind: z.optional(z.enum(["single", "multi", "text"])),
  options: z.optional(z.array(QuestionOptionSchema)),
  allow_other: z.optional(z.boolean()),
  required: z.optional(z.boolean()),
});

/** One field of the `InlineFormCard` JSON Schema subset (FR-UI-12). */
export const JsonSchemaFieldSchema = z.strictObject({
  type: z.enum(["string", "number", "integer", "boolean", "array"]),
  title: optStr,
  description: optStr,
  enum: z.optional(z.array(str)),
  items: z.optional(
    z.strictObject({
      type: z.literal("string"),
      enum: z.optional(z.array(str)),
    }),
  ),
  default: z.optional(z.unknown()),
  minLength: z.optional(nonNegInt),
  maxLength: z.optional(nonNegInt),
  minimum: z.optional(z.number()),
  maximum: z.optional(z.number()),
  pattern: optStr,
  format: z.optional(z.enum(["email", "uri", "date"])),
});

/** JSON Schema subset accepted by `hitl.question_request.schema` when `kind === "form"`. */
export const JsonSchemaSubsetSchema = z.strictObject({
  type: z.optional(z.literal("object")),
  title: optStr,
  description: optStr,
  properties: z.record(z.string(), JsonSchemaFieldSchema),
  required: z.optional(z.array(str)),
});

export const PlanStepSchema = z.strictObject({
  id: IdSchema,
  title: str,
  status: z.enum(["pending", "active", "done", "skipped", "failed"]),
  detail: optStr,
});

export const RunUsageSchema = z.strictObject({
  input_tokens: z.optional(nonNegInt),
  output_tokens: z.optional(nonNegInt),
  latency_ms: z.optional(z.number().check(z.nonnegative())),
});

// ---------------------------------------------------------------------------
// The 15 canonical event payloads (FR-PRO-02)
// ---------------------------------------------------------------------------

export const RunStartPayloadSchema = z.strictObject({
  input_message_id: IdSchema,
  model: optStr,
  connectors: z.optional(z.array(ConnectorHealthSchema)),
  metadata: z.optional(JsonObjectSchema),
});

export const RunEndPayloadSchema = z.strictObject({
  status: z.enum(["completed", "cancelled"]),
  usage: z.optional(RunUsageSchema),
});

export const RunErrorPayloadSchema = z.strictObject({
  code: IdSchema,
  message: str,
  recoverable: z.boolean(),
  details: z.optional(JsonObjectSchema),
});

export const TextDeltaPayloadSchema = z.strictObject({
  message_id: IdSchema,
  delta: str,
  index: z.optional(nonNegInt),
});

export const ReasoningDeltaPayloadSchema = z.strictObject({
  block_id: IdSchema,
  delta: str,
  status: z.optional(z.enum(["thinking", "done"])),
  duration_ms: z.optional(z.number().check(z.nonnegative())),
});

export const ToolCallPayloadSchema = z.strictObject({
  call_id: IdSchema,
  name: IdSchema,
  /** Parsed arguments, or a (possibly partial / malformed) JSON string while streaming. */
  args: z.union([JsonObjectSchema, str]),
  status: z.enum(["pending", "running"]),
  started_at: z.optional(IsoTimestampSchema),
});

export const ToolResultPayloadSchema = z.strictObject({
  call_id: IdSchema,
  output: z.unknown(),
  is_error: z.boolean(),
  duration_ms: z.optional(z.number().check(z.nonnegative())),
});

export const PlanUpdatePayloadSchema = z.strictObject({
  plan_id: IdSchema,
  steps: z.array(PlanStepSchema),
});

export const SubagentStatusPayloadSchema = z.strictObject({
  subagent_id: IdSchema,
  name: IdSchema,
  status: z.enum(["spawned", "running", "completed", "failed"]),
  child_run_id: IdSchema,
  summary: optStr,
});

export const HitlApprovalRequestPayloadSchema = z.strictObject({
  request_id: IdSchema,
  call_id: z.optional(IdSchema),
  tool_name: IdSchema,
  title: optStr,
  description: optStr,
  args: JsonObjectSchema,
  editable_fields: z.optional(z.array(str)),
  draft: z.optional(DraftPayloadSchema),
  expires_at: z.optional(IsoTimestampSchema),
});

export const HitlQuestionRequestPayloadSchema = z.strictObject({
  request_id: IdSchema,
  kind: z.enum(["single", "multi", "stepped", "form"]),
  title: IdSchema,
  description: optStr,
  questions: z.optional(z.array(QuestionItemSchema)),
  schema: z.optional(JsonSchemaSubsetSchema),
  expires_at: z.optional(IsoTimestampSchema),
});

export const HitlResponsePayloadSchema = z.strictObject({
  request_id: IdSchema,
  decision: z.enum(["approved", "denied", "edited", "answered", "expired"]),
  edited_args: z.optional(JsonObjectSchema),
  answers: z.optional(JsonObjectSchema),
  actor: optStr,
});

export const ArtifactOpenPayloadSchema = z.strictObject({
  artifact_id: IdSchema,
  kind: z.enum(["code", "markdown", "html", "diff"]),
  title: str,
  language: optStr,
  content: optStr,
  filename: optStr,
});

export const ArtifactDeltaPayloadSchema = z.strictObject({
  artifact_id: IdSchema,
  delta: str,
  patch_mode: z.optional(z.enum(["append", "replace"])),
});

export const CitationAddPayloadSchema = z.strictObject({
  citation_id: IdSchema,
  message_id: IdSchema,
  index: nonNegInt,
  source_url: str,
  title: str,
  snippet: str,
  span: z.optional(
    z.strictObject({
      start: nonNegInt,
      end: nonNegInt,
    }),
  ),
});

// ---------------------------------------------------------------------------
// Event variants and discriminated union
// ---------------------------------------------------------------------------

function event<T extends string, P extends z.core.$ZodType>(type: T, payload: P) {
  return z.strictObject({
    ...envelopeShape,
    type: z.literal(type),
    payload,
  });
}

export const RunStartEventSchema = event("run.start", RunStartPayloadSchema);
export const RunEndEventSchema = event("run.end", RunEndPayloadSchema);
export const RunErrorEventSchema = event("run.error", RunErrorPayloadSchema);
export const TextDeltaEventSchema = event("text.delta", TextDeltaPayloadSchema);
export const ReasoningDeltaEventSchema = event("reasoning.delta", ReasoningDeltaPayloadSchema);
export const ToolCallEventSchema = event("tool.call", ToolCallPayloadSchema);
export const ToolResultEventSchema = event("tool.result", ToolResultPayloadSchema);
export const PlanUpdateEventSchema = event("plan.update", PlanUpdatePayloadSchema);
export const SubagentStatusEventSchema = event("subagent.status", SubagentStatusPayloadSchema);
export const HitlApprovalRequestEventSchema = event(
  "hitl.approval_request",
  HitlApprovalRequestPayloadSchema,
);
export const HitlQuestionRequestEventSchema = event(
  "hitl.question_request",
  HitlQuestionRequestPayloadSchema,
);
export const HitlResponseEventSchema = event("hitl.response", HitlResponsePayloadSchema);
export const ArtifactOpenEventSchema = event("artifact.open", ArtifactOpenPayloadSchema);
export const ArtifactDeltaEventSchema = event("artifact.delta", ArtifactDeltaPayloadSchema);
export const CitationAddEventSchema = event("citation.add", CitationAddPayloadSchema);

/** All 15 canonical event type discriminators, in spec order. */
export const AVREL_EVENT_TYPES = [
  "run.start",
  "run.end",
  "run.error",
  "text.delta",
  "reasoning.delta",
  "tool.call",
  "tool.result",
  "plan.update",
  "subagent.status",
  "hitl.approval_request",
  "hitl.question_request",
  "hitl.response",
  "artifact.open",
  "artifact.delta",
  "citation.add",
] as const;

export type AvrelEventType = (typeof AVREL_EVENT_TYPES)[number];

export const AVREL_HITL_EVENT_TYPES = [
  "hitl.approval_request",
  "hitl.question_request",
  "hitl.response",
] as const;

export type AvrelHitlEventType = (typeof AVREL_HITL_EVENT_TYPES)[number];

/** Discriminated union over all 15 canonical server-to-client events. */
export const AvrelEventSchema = z.discriminatedUnion("type", [
  RunStartEventSchema,
  RunEndEventSchema,
  RunErrorEventSchema,
  TextDeltaEventSchema,
  ReasoningDeltaEventSchema,
  ToolCallEventSchema,
  ToolResultEventSchema,
  PlanUpdateEventSchema,
  SubagentStatusEventSchema,
  HitlApprovalRequestEventSchema,
  HitlQuestionRequestEventSchema,
  HitlResponseEventSchema,
  ArtifactOpenEventSchema,
  ArtifactDeltaEventSchema,
  CitationAddEventSchema,
]);
