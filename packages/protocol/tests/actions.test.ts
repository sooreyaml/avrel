import { describe, expect, it } from "vitest";

import {
  AVREL_ACTION_TYPES,
  isAvrelAction,
  parseAvrelAction,
  safeParseAvrelAction,
} from "../src/index.js";
import { TS } from "./helpers.js";

const VALID_ACTIONS: Record<(typeof AVREL_ACTION_TYPES)[number], Record<string, unknown>> = {
  "run.create": {
    type: "run.create",
    thread_id: "thr_1",
    message: {
      id: "msg_1",
      content: "Review PR 482",
      attachments: [{ id: "att_1", name: "diff.patch", mime_type: "text/x-diff", size_bytes: 120 }],
    },
    metadata: { source: "composer" },
  },
  "hitl.submit": {
    type: "hitl.submit",
    request_id: "hitl_1",
    decision: "edited",
    edited_args: { branch: "dev" },
    comment: "Use dev",
  },
  "run.cancel": { type: "run.cancel", run_id: "run_1", reason: "user stopped" },
  "run.steer": { type: "run.steer", run_id: "run_1", instruction: "Focus on tests" },
  ping: { type: "ping", ts: TS },
  pong: { type: "pong", ts: TS },
};

const MALFORMED_ACTIONS: Record<(typeof AVREL_ACTION_TYPES)[number], Record<string, unknown>[]> = {
  "run.create": [
    { type: "run.create", thread_id: "thr_1" },
    { type: "run.create", thread_id: "", message: { id: "m", content: "c" } },
    { type: "run.create", thread_id: "t", message: { id: "m" } },
    { type: "run.create", thread_id: "t", message: { id: "m", content: "c", attachments: [{}] } },
    { type: "run.create", thread_id: "t", message: { id: "m", content: "c" }, extra: 1 },
  ],
  "hitl.submit": [
    { type: "hitl.submit", request_id: "r" },
    { type: "hitl.submit", request_id: "r", decision: "expired" },
    { type: "hitl.submit", request_id: "r", decision: "approved", edited_args: "x" },
    { type: "hitl.submit", request_id: "", decision: "approved" },
  ],
  "run.cancel": [{ type: "run.cancel" }, { type: "run.cancel", run_id: 1 }],
  "run.steer": [
    { type: "run.steer", run_id: "r" },
    { type: "run.steer", run_id: "r", instruction: "" },
  ],
  ping: [{ type: "ping" }, { type: "ping", ts: "now" }],
  pong: [{ type: "pong" }, { type: "pong", ts: 123 }],
};

describe.each(AVREL_ACTION_TYPES)("action %s", (type) => {
  it("accepts a valid action", () => {
    expect(parseAvrelAction(VALID_ACTIONS[type])).toEqual(VALID_ACTIONS[type]);
    expect(isAvrelAction(VALID_ACTIONS[type])).toBe(true);
  });

  it("accepts the minimal action", () => {
    const minimal = Object.fromEntries(
      Object.entries(VALID_ACTIONS[type]).filter(
        ([key]) => !["metadata", "reason", "comment", "edited_args"].includes(key),
      ),
    );
    if (type === "run.create") {
      minimal.message = { id: "msg_1", content: "hi" };
    }
    expect(safeParseAvrelAction(minimal).success).toBe(true);
  });

  it("rejects malformed actions", () => {
    for (const action of MALFORMED_ACTIONS[type]) {
      expect(safeParseAvrelAction(action).success, JSON.stringify(action)).toBe(false);
    }
  });
});

describe("action union", () => {
  it("declares 6 action types", () => {
    expect(AVREL_ACTION_TYPES).toHaveLength(6);
  });

  it("rejects unknown or missing types and non-objects", () => {
    expect(safeParseAvrelAction({ type: "run.pause", run_id: "r" }).success).toBe(false);
    expect(safeParseAvrelAction({ run_id: "r" }).success).toBe(false);
    for (const value of [null, "ping", 1, []]) {
      expect(safeParseAvrelAction(value).success).toBe(false);
    }
  });

  it("does not accept server events as actions", () => {
    expect(safeParseAvrelAction({ type: "run.start" }).success).toBe(false);
  });
});
