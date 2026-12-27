import { describe, expect, it } from "vitest";

import {
  AVREL_EVENT_TYPES,
  AvrelEventEnvelopeSchema,
  isAvrelEvent,
  isAvrelEventOfType,
  isHitlEvent,
  isRunLifecycleEvent,
  isTerminalRunEvent,
  parseAvrelEvent,
  parseAvrelEventJson,
  safeParseAvrelEvent,
} from "../src/index.js";
import * as z from "zod/mini";
import { MALFORMED_PAYLOADS, ULID_A, UUID_V7, VALID_PAYLOADS, envelope } from "./helpers.js";

describe("canonical event taxonomy", () => {
  it("declares exactly the 15 canonical event types", () => {
    expect(AVREL_EVENT_TYPES).toHaveLength(15);
    expect(new Set(AVREL_EVENT_TYPES).size).toBe(15);
    expect(Object.keys(VALID_PAYLOADS).sort()).toEqual([...AVREL_EVENT_TYPES].sort());
  });
});

describe.each(AVREL_EVENT_TYPES)("event %s", (type) => {
  it("accepts a valid payload", () => {
    const event = envelope(type, VALID_PAYLOADS[type]);
    const parsed = parseAvrelEvent(event);
    expect(parsed.type).toBe(type);
    expect(parsed).toEqual(event);
    expect(isAvrelEvent(event)).toBe(true);
    expect(isAvrelEventOfType(event, type)).toBe(true);
  });

  it("accepts parent_run_id and UUIDv7 event ids", () => {
    const event = envelope(type, VALID_PAYLOADS[type], {
      parent_run_id: "run_parent",
      event_id: UUID_V7,
    });
    expect(safeParseAvrelEvent(event).success).toBe(true);
  });

  it("rejects malformed payloads", () => {
    for (const payload of MALFORMED_PAYLOADS[type]) {
      const result = safeParseAvrelEvent(envelope(type, payload));
      expect(result.success, JSON.stringify(payload)).toBe(false);
    }
  });

  it("rejects a missing payload and unknown payload keys", () => {
    const { payload: _payload, ...withoutPayload } = envelope(type, VALID_PAYLOADS[type]);
    expect(safeParseAvrelEvent(withoutPayload).success).toBe(false);
    const extra = envelope(type, { ...VALID_PAYLOADS[type], unexpected_key: true });
    expect(safeParseAvrelEvent(extra).success).toBe(false);
  });
});

describe("event envelope", () => {
  const valid = envelope("text.delta", VALID_PAYLOADS["text.delta"]);

  it.each([
    ["wrong version", { v: 2 }],
    ["boolean version", { v: true }],
    ["string version", { v: "1" }],
    ["uuid v4 event id", { event_id: "0190a5d2-7c3e-4b3a-9c1d-2f3e4a5b6c7d" }],
    ["short event id", { event_id: "01JGZ0Q4Y8V3K2M5N6P7Q8R9S" }],
    ["invalid crockford char", { event_id: "01JGZ0Q4Y8V3K2M5N6P7Q8R9SU" }],
    ["negative seq", { seq: -1 }],
    ["fractional seq", { seq: 1.5 }],
    ["string seq", { seq: "1" }],
    ["non ISO timestamp", { ts: "2026-12-27 01:00:00" }],
    ["timestamp without timezone", { ts: "2026-12-27T01:00:00" }],
    ["invalid calendar date", { ts: "2026-02-30T01:00:00Z" }],
    ["empty thread_id", { thread_id: "" }],
    ["empty run_id", { run_id: "" }],
    ["null parent_run_id", { parent_run_id: null }],
    ["unknown event type", { type: "run.paused" }],
    ["unknown envelope key", { trace_id: "x" }],
  ])("rejects %s", (_label, override) => {
    expect(safeParseAvrelEvent({ ...valid, ...override }).success).toBe(false);
  });

  it.each([
    ["seq zero", { seq: 0 }],
    ["offset timestamp", { ts: "2026-12-27T02:00:00+01:00" }],
    ["timestamp without millis", { ts: "2026-12-27T01:00:00Z" }],
    ["lowercase ulid", { event_id: ULID_A.toLowerCase() }],
  ])("accepts %s", (_label, override) => {
    expect(safeParseAvrelEvent({ ...valid, ...override }).success).toBe(true);
  });

  it.each(["v", "event_id", "seq", "ts", "thread_id", "run_id", "type"])(
    "rejects a missing %s",
    (key) => {
      const copy: Record<string, unknown> = { ...valid };
      delete copy[key];
      expect(safeParseAvrelEvent(copy).success).toBe(false);
    },
  );

  it("rejects non-objects", () => {
    for (const value of [null, undefined, 1, "event", [], true]) {
      expect(safeParseAvrelEvent(value).success).toBe(false);
    }
  });

  it("throws from parseAvrelEvent on invalid input", () => {
    expect(() => parseAvrelEvent({ ...valid, v: 2 })).toThrow();
    expect(parseAvrelEventJson(JSON.stringify(valid)).type).toBe("text.delta");
  });

  it("validates framing with the untyped envelope schema", () => {
    expect(z.safeParse(AvrelEventEnvelopeSchema, { ...valid, type: "future.event" }).success).toBe(
      true,
    );
  });
});

describe("type guards", () => {
  it("identifies HITL events", () => {
    for (const type of AVREL_EVENT_TYPES) {
      const event = envelope(type, VALID_PAYLOADS[type]);
      expect(isHitlEvent(event)).toBe(type.startsWith("hitl."));
    }
    expect(isHitlEvent(envelope("hitl.response", { request_id: "r" }))).toBe(false);
    expect(isHitlEvent(null)).toBe(false);
  });

  it("identifies lifecycle and terminal events", () => {
    expect(isRunLifecycleEvent(envelope("run.start", VALID_PAYLOADS["run.start"]))).toBe(true);
    expect(isRunLifecycleEvent(envelope("text.delta", VALID_PAYLOADS["text.delta"]))).toBe(false);
    expect(isTerminalRunEvent(envelope("run.end", VALID_PAYLOADS["run.end"]))).toBe(true);
    expect(isTerminalRunEvent(envelope("run.error", VALID_PAYLOADS["run.error"]))).toBe(true);
    expect(isTerminalRunEvent(envelope("run.start", VALID_PAYLOADS["run.start"]))).toBe(false);
  });

  it("does not match a different event type", () => {
    const event = envelope("tool.call", VALID_PAYLOADS["tool.call"]);
    expect(isAvrelEventOfType(event, "tool.result")).toBe(false);
  });
});
