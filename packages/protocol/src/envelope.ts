import * as z from "zod/mini";

/** Avrel protocol major version carried in every envelope (`v`). */
export const AVREL_PROTOCOL_VERSION = 1 as const;

/**
 * `event_id`: ULID or UUIDv7 (FR-PRO-01). Maps to SSE `id:` and WS `last_event_id`.
 * ULID: Crockford base32, 26 chars. UUIDv7: RFC 9562 version nibble 7.
 */
export const EventIdSchema = z.union([z.ulid(), z.uuidv7()]);

/** ISO-8601 timestamp; UTC `Z` or an explicit numeric offset. */
export const IsoTimestampSchema = z.union([z.iso.datetime(), z.iso.datetime({ offset: true })]);

/** Non-empty identifier string (thread, run, message, call, ...). */
export const IdSchema = z.string().check(z.minLength(1));

/** Arbitrary JSON object (`Record<string, unknown>`). */
export const JsonObjectSchema = z.record(z.string(), z.unknown());

/** Fields shared by every server-to-client event (FR-PRO-01). */
export const envelopeShape = {
  v: z.literal(AVREL_PROTOCOL_VERSION),
  event_id: EventIdSchema,
  /** Monotonic non-negative integer per run_id (runs start at 1). */
  seq: z.int().check(z.nonnegative()),
  ts: IsoTimestampSchema,
  thread_id: IdSchema,
  run_id: IdSchema,
  parent_run_id: z.optional(IdSchema),
};

/** Envelope with an untyped payload; useful for inspecting framing before dispatch. */
export const AvrelEventEnvelopeSchema = z.strictObject({
  ...envelopeShape,
  type: IdSchema,
  payload: z.unknown(),
});

export type AvrelEventEnvelope<T extends string = string, P = unknown> = {
  v: 1;
  event_id: string;
  seq: number;
  ts: string;
  thread_id: string;
  run_id: string;
  parent_run_id?: string;
  type: T;
  payload: P;
};
