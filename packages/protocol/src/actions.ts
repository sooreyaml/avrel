import * as z from "zod/mini";

import { IdSchema, IsoTimestampSchema, JsonObjectSchema } from "./envelope.js";

/** Reference to an uploaded attachment on a user message. */
export const AttachmentRefSchema = z.strictObject({
  id: IdSchema,
  name: z.optional(z.string()),
  mime_type: z.optional(z.string()),
  url: z.optional(z.string()),
  size_bytes: z.optional(z.int().check(z.nonnegative())),
});

export const UserMessageSchema = z.strictObject({
  id: IdSchema,
  content: z.string(),
  attachments: z.optional(z.array(AttachmentRefSchema)),
});

/** `run.create` — start a run (POST /avrel/runs or WS frame). */
export const RunCreateActionSchema = z.strictObject({
  type: z.literal("run.create"),
  thread_id: IdSchema,
  message: UserMessageSchema,
  metadata: z.optional(JsonObjectSchema),
});

/** `hitl.submit` — answer an approval or question gate. */
export const HitlSubmitActionSchema = z.strictObject({
  type: z.literal("hitl.submit"),
  request_id: IdSchema,
  decision: z.enum(["approved", "denied", "edited", "answered"]),
  edited_args: z.optional(JsonObjectSchema),
  answers: z.optional(JsonObjectSchema),
  comment: z.optional(z.string()),
});

/** `run.cancel` — stop a running turn. */
export const RunCancelActionSchema = z.strictObject({
  type: z.literal("run.cancel"),
  run_id: IdSchema,
  reason: z.optional(z.string()),
});

/** `run.steer` — inject a mid-run instruction (WS-first). */
export const RunSteerActionSchema = z.strictObject({
  type: z.literal("run.steer"),
  run_id: IdSchema,
  instruction: IdSchema,
});

export const PingActionSchema = z.strictObject({
  type: z.literal("ping"),
  ts: IsoTimestampSchema,
});

export const PongActionSchema = z.strictObject({
  type: z.literal("pong"),
  ts: IsoTimestampSchema,
});

export const AVREL_ACTION_TYPES = [
  "run.create",
  "hitl.submit",
  "run.cancel",
  "run.steer",
  "ping",
  "pong",
] as const;

export type AvrelActionType = (typeof AVREL_ACTION_TYPES)[number];

/** Discriminated union over all 6 client-to-server actions (FR-PRO-03). */
export const AvrelActionSchema = z.discriminatedUnion("type", [
  RunCreateActionSchema,
  HitlSubmitActionSchema,
  RunCancelActionSchema,
  RunSteerActionSchema,
  PingActionSchema,
  PongActionSchema,
]);
