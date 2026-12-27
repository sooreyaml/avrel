import * as z from "zod/mini";

import { AVREL_ACTION_TYPES, AvrelActionSchema } from "./actions.js";
import { AvrelEventEnvelopeSchema } from "./envelope.js";
import {
  AVREL_EVENT_TYPES,
  AVREL_HITL_EVENT_TYPES,
  AvrelEventSchema,
  type AvrelEventType,
} from "./events.js";
import type { AvrelAction } from "./types.js";
import type { AvrelEvent, AvrelEventOfType, AvrelHitlEvent } from "./types.js";

export * from "./envelope.js";
export * from "./events.js";
export * from "./actions.js";
export type * from "./types.js";

export type AvrelSafeParseResult<T> =
  { success: true; data: T } | { success: false; error: z.core.$ZodError };

/** Parse and validate an unknown value as a canonical Avrel event. Throws on failure. */
export function parseAvrelEvent(input: unknown): AvrelEvent {
  return z.parse(AvrelEventSchema, input);
}

/** Validate an unknown value as a canonical Avrel event without throwing. */
export function safeParseAvrelEvent(input: unknown): AvrelSafeParseResult<AvrelEvent> {
  return z.safeParse(AvrelEventSchema, input);
}

/** Parse and validate an unknown value as a client-to-server action. Throws on failure. */
export function parseAvrelAction(input: unknown): AvrelAction {
  return z.parse(AvrelActionSchema, input);
}

/** Validate an unknown value as a client-to-server action without throwing. */
export function safeParseAvrelAction(input: unknown): AvrelSafeParseResult<AvrelAction> {
  return z.safeParse(AvrelActionSchema, input);
}

/** Parse JSON text (e.g. one JSONL fixture line or a WS frame) as an Avrel event. */
export function parseAvrelEventJson(text: string): AvrelEvent {
  return parseAvrelEvent(JSON.parse(text) as unknown);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Type guard: true when `value` is a valid canonical Avrel event. */
export function isAvrelEvent(value: unknown): value is AvrelEvent {
  return z.safeParse(AvrelEventSchema, value).success;
}

/** Type guard: true when `value` is a valid Avrel event envelope (any `type`). */
export function isAvrelEventEnvelope(value: unknown): boolean {
  return z.safeParse(AvrelEventEnvelopeSchema, value).success;
}

/** Type guard: true when `value` is a valid client-to-server action. */
export function isAvrelAction(value: unknown): value is AvrelAction {
  return z.safeParse(AvrelActionSchema, value).success;
}

/** True when `value` is one of the 15 canonical event type strings. */
export function isAvrelEventType(value: unknown): value is AvrelEventType {
  return typeof value === "string" && (AVREL_EVENT_TYPES as readonly string[]).includes(value);
}

/** Type guard for an event of a specific `type`, e.g. `isAvrelEventOfType(e, "tool.call")`. */
export function isAvrelEventOfType<T extends AvrelEventType>(
  value: unknown,
  type: T,
): value is AvrelEventOfType<T> {
  return isRecord(value) && value.type === type && isAvrelEvent(value);
}

/** Type guard: true for `hitl.approval_request`, `hitl.question_request` and `hitl.response`. */
export function isHitlEvent(value: unknown): value is AvrelHitlEvent {
  return (
    isRecord(value) &&
    (AVREL_HITL_EVENT_TYPES as readonly unknown[]).includes(value.type) &&
    isAvrelEvent(value)
  );
}

/** Type guard: true for `run.start`, `run.end` and `run.error`. */
export function isRunLifecycleEvent(
  value: unknown,
): value is AvrelEventOfType<"run.start" | "run.end" | "run.error"> {
  return (
    isRecord(value) &&
    (value.type === "run.start" || value.type === "run.end" || value.type === "run.error") &&
    isAvrelEvent(value)
  );
}

/** Type guard: true for terminal run events (`run.end` or `run.error`). */
export function isTerminalRunEvent(
  value: unknown,
): value is AvrelEventOfType<"run.end" | "run.error"> {
  return (
    isRecord(value) &&
    (value.type === "run.end" || value.type === "run.error") &&
    isAvrelEvent(value)
  );
}

export { AVREL_ACTION_TYPES };
