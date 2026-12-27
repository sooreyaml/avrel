import { AVREL_EVENT_TYPES } from "@avrel/protocol";
import { describe, expect, it, vi } from "vitest";

import { LruSet } from "../src/store/lru.js";
import {
  reduceAvrelEvent,
  reduceAvrelEvents,
  reduceAvrelEventWithOutcome,
} from "../src/store/reducer.js";
import { createInitialState } from "../src/store/state.js";
import { createAvrelStore } from "../src/store/store.js";
import { ev, FIXTURE_NAMES, loadFixture } from "./helpers.js";

function summarize(name: string) {
  const events = loadFixture(name);
  const state = reduceAvrelEvents(createInitialState(), events);
  return { events, state };
}

describe("LRU seen-event set", () => {
  it("evicts the oldest id beyond capacity and is immutable", () => {
    const a = new LruSet(2);
    const b = a.add("x").add("y").add("z");
    expect(a.size).toBe(0);
    expect(b.values()).toEqual(["y", "z"]);
    expect(b.has("x")).toBe(false);
    expect(b.add("y")).toBe(b);
  });

  it("rejects invalid capacities", () => {
    expect(() => new LruSet(0)).toThrow(RangeError);
  });
});

describe("fixture replay through the reducer", () => {
  it("covers all 15 canonical event types across fixtures", () => {
    const seen = new Set<string>();
    for (const name of FIXTURE_NAMES) for (const e of loadFixture(name)) seen.add(e.type);
    expect([...seen].sort()).toEqual([...AVREL_EVENT_TYPES].sort());
  });

  it("pr-code-review: reasoning, plan, streamed tool args, diff artifact, edited approval", () => {
    const { state } = summarize("pr-code-review");
    const run = state.runs["run_pr_review_001"];
    expect(run?.status).toBe("completed");
    expect(run?.usage?.input_tokens).toBe(2310);
    expect(run?.toolCallIds).toEqual(["call_diff", "call_tests", "call_push"]);
    expect(state.toolCalls["call_diff"]?.args).toEqual({ pull_number: 482 });
    expect(state.toolCalls["call_diff"]?.status).toBe("done");
    expect(state.toolCalls["call_push"]?.args).toMatchObject({ branch: "fix/retry-backoff" });
    const hitl = state.hitlRequests["hitl_pr_push_fix"];
    expect(hitl?.status).toBe("resolved");
    expect(hitl?.decision).toBe("edited");
    expect(hitl?.submissionState).toBe("resolved");
    expect(state.artifacts["art_fix_diff"]?.kind).toBe("diff");
    expect(state.artifacts["art_fix_diff"]?.content.length).toBeGreaterThan(0);
    expect(state.artifacts["art_fix_diff"]?.status).toBe("complete");
    const reasoning = state.reasoningBlocks["rsn_pr_1"];
    expect(reasoning?.status).toBe("done");
    expect(reasoning?.collapsed).toBe(true);
    const assistant = state.messages["msg_pr_assistant_001"];
    expect(assistant?.content.startsWith("I reviewed PR #482.")).toBe(true);
    expect(assistant?.content.endsWith("good to merge.")).toBe(true);
    expect(assistant?.status).toBe("complete");
    expect(state.messages["msg_pr_assistant_001"]?.role).toBe("assistant");
    expect(state.plans["plan_pr"]?.steps.length).toBeGreaterThan(0);
    expect(state.lastSeqByRun["run_pr_review_001"]).toBe(33);
  });

  it("deep-research: 3-level nested subagents, citations, artifact replace", () => {
    const { state } = summarize("deep-research-citations");
    const root = state.runs["run_research_root"];
    expect(root?.parentRunId).toBeNull();
    expect(state.runs["run_research_web"]?.parentRunId).toBe("run_research_root");
    expect(state.runs["run_research_sources"]?.parentRunId).toBe("run_research_web");
    expect(state.runs["run_research_extract"]?.parentRunId).toBe("run_research_sources");
    const thread = state.threads[root?.threadId ?? ""];
    expect(thread?.runIds).toEqual(["run_research_root"]);
    expect(state.subagents["sub_extract"]?.status).toBe("completed");
    expect(state.subagents["sub_web"]?.status).toBe("completed");
    expect(Object.keys(state.citations).sort()).toEqual(["cit_1", "cit_2", "cit_3"]);
    expect(state.messages["msg_research_assistant_001"]?.citationIds).toEqual([
      "cit_1",
      "cit_2",
      "cit_3",
    ]);
    expect(state.artifacts["art_notes"]?.content.startsWith("# Notes")).toBe(true);
    expect(root?.status).toBe("completed");
  });

  it("incident-triage: form, stepped and single questions plus approval, tool error recovery", () => {
    const { state } = summarize("incident-triage-form");
    expect(state.hitlRequests["hitl_incident_form"]?.kind).toBe("form");
    expect(state.hitlRequests["hitl_incident_steps"]?.kind).toBe("stepped");
    expect(state.hitlRequests["hitl_incident_rollback"]?.kind).toBe("single");
    expect(state.hitlRequests["hitl_incident_page"]?.decision).toBe("approved");
    for (const h of Object.values(state.hitlRequests)) expect(h.status).toBe("resolved");
    expect(state.toolCalls["call_logs"]?.status).toBe("error");
    expect(state.toolCalls["call_logs_retry"]?.status).toBe("done");
    expect(state.runs["run_incident_001"]?.status).toBe("completed");
    expect(state.runs["run_incident_001"]?.hitlRequestIds).toHaveLength(4);
  });

  it("edge-cases: duplicates, gaps, malformed tool JSON, expiry, cancellation, child errors", () => {
    const { state } = summarize("edge-cases");
    expect(state.messages["msg_edge_dup_a"]?.content).toBe("Hello world");
    // seq 4 arrived before seq 3; seq 3 is late (<= lastSeq) and dropped per FR-ADP-01.
    expect(state.messages["msg_edge_gap_a"]?.content).toBe("one three four");
    expect(state.sequenceGaps).toEqual([
      expect.objectContaining({ runId: "run_edge_gap", expectedSeq: 3, receivedSeq: 4 }),
    ]);
    const bad = state.toolCalls["call_bad"];
    expect(bad?.status).toBe("error");
    expect(bad?.argsState).toBe("malformed");
    expect(bad?.args).toBeNull();
    expect(Object.keys(state.toolCalls).filter((id) => id.startsWith("call_bad"))).toEqual([
      "call_bad",
    ]);
    expect(state.runs["run_edge_bad_tool_json"]?.status).toBe("error");
    expect(state.runs["run_edge_bad_tool_json"]?.error?.recoverable).toBe(true);
    expect(state.hitlRequests["hitl_edge_denied"]?.decision).toBe("denied");
    expect(state.hitlRequests["hitl_edge_edited"]?.decision).toBe("edited");
    expect(state.hitlRequests["hitl_edge_expired"]?.decision).toBe("expired");
    expect(state.runs["run_edge_expired"]?.error?.code).toBe("hitl_expired");
    expect(state.runs["run_edge_cancelled"]?.status).toBe("cancelled");
    expect(state.runs["run_edge_stall_child"]?.status).toBe("error");
    expect(state.subagents["sub_edge"]?.status).toBe("failed");
  });

  for (const name of FIXTURE_NAMES) {
    it(`${name}: replaying the whole trace again is a no-op and creates no duplicates`, () => {
      const events = loadFixture(name);
      const once = reduceAvrelEvents(createInitialState(), events);
      const twice = reduceAvrelEvents(once, events);
      expect(twice).toBe(once);
      const interleaved = reduceAvrelEvents(
        createInitialState(),
        events.flatMap((e) => [e, e]),
      );
      expect(interleaved).toEqual(once);
      for (const key of [
        "messages",
        "toolCalls",
        "artifacts",
        "citations",
        "hitlRequests",
        "subagents",
      ] as const) {
        const ids = Object.keys(once[key]);
        expect(new Set(ids).size).toBe(ids.length);
      }
      for (const order of Object.values(once.messageOrderByThread)) {
        expect(new Set(order).size).toBe(order.length);
      }
      for (const run of Object.values(once.runs)) {
        expect(new Set(run.toolCallIds).size).toBe(run.toolCallIds.length);
      }
    });
  }

  it("drops an event whose id was already seen even if its seq is higher", () => {
    const a = ev("run.start", 1, { input_message_id: "m" });
    const b = ev("text.delta", 2, { message_id: "a", delta: "x" });
    const s1 = reduceAvrelEvents(createInitialState(), [a, b]);
    const replayedWithNewSeq = { ...b, seq: 3 };
    expect(reduceAvrelEvent(s1, replayedWithNewSeq)).toBe(s1);
  });

  it("reports gap outcomes", () => {
    const s1 = reduceAvrelEvent(
      createInitialState(),
      ev("run.start", 1, { input_message_id: "m" }),
    );
    const result = reduceAvrelEventWithOutcome(
      s1,
      ev("text.delta", 3, { message_id: "a", delta: "x" }),
    );
    expect(result.outcome).toBe("gap");
    expect(
      reduceAvrelEventWithOutcome(s1, ev("text.delta", 2, { message_id: "a", delta: "x" })).outcome,
    ).toBe("applied");
  });
});

describe("reducer semantics", () => {
  it("streams partial tool args then parses them, and marks malformed args on result", () => {
    let s = reduceAvrelEvent(createInitialState(), ev("run.start", 1, { input_message_id: "m" }));
    s = reduceAvrelEvent(
      s,
      ev("tool.call", 2, { call_id: "c", name: "q", args: '{"a":', status: "pending" }),
    );
    expect(s.toolCalls["c"]?.argsState).toBe("streaming");
    s = reduceAvrelEvent(
      s,
      ev("tool.call", 3, { call_id: "c", name: "q", args: { a: 1 }, status: "running" }),
    );
    expect(s.toolCalls["c"]?.args).toEqual({ a: 1 });
    expect(s.toolCalls["c"]?.argsState).toBe("parsed");
    // string that parses to a non-object stays streaming
    s = reduceAvrelEvent(
      s,
      ev("tool.call", 4, { call_id: "d", name: "q", args: "[1,2]", status: "pending" }),
    );
    expect(s.toolCalls["d"]?.argsState).toBe("streaming");
  });

  it("does not regress a finished tool call and handles result before call", () => {
    let s = reduceAvrelEvent(
      createInitialState(),
      ev("tool.result", 1, { call_id: "c", output: "ok", is_error: false }),
    );
    expect(s.toolCalls["c"]?.status).toBe("done");
    s = reduceAvrelEvent(
      s,
      ev("tool.call", 2, { call_id: "c", name: "q", args: {}, status: "running" }),
    );
    expect(s.toolCalls["c"]?.status).toBe("done");
    expect(s.runs["run_test"]?.toolCallIds).toEqual(["c"]);
  });

  it("appends and replaces artifact content, creating a placeholder for orphan deltas", () => {
    let s = reduceAvrelEvent(
      createInitialState(),
      ev("artifact.delta", 1, { artifact_id: "a", delta: "x" }),
    );
    s = reduceAvrelEvent(s, ev("artifact.delta", 2, { artifact_id: "a", delta: "y" }));
    expect(s.artifacts["a"]?.content).toBe("xy");
    s = reduceAvrelEvent(
      s,
      ev("artifact.open", 3, { artifact_id: "a", kind: "code", title: "T", content: "init" }),
    );
    expect(s.artifacts["a"]?.content).toBe("init");
    expect(s.artifacts["a"]?.kind).toBe("code");
    s = reduceAvrelEvent(
      s,
      ev("artifact.delta", 4, { artifact_id: "a", delta: "z", patch_mode: "replace" }),
    );
    expect(s.artifacts["a"]?.content).toBe("z");
    expect(s.artifactOrderByThread["thread_test"]).toEqual(["a"]);
  });

  it("keeps reasoning expanded while thinking and collapses on text or tool.call", () => {
    let s = reduceAvrelEvent(
      createInitialState(),
      ev("reasoning.delta", 1, { block_id: "r", delta: "think", status: "thinking" }),
    );
    expect(s.reasoningBlocks["r"]?.collapsed).toBe(false);
    s = reduceAvrelEvent(s, ev("reasoning.delta", 2, { block_id: "r", delta: " more" }));
    expect(s.reasoningBlocks["r"]?.text).toBe("think more");
    s = reduceAvrelEvent(
      s,
      ev("tool.call", 3, { call_id: "c", name: "n", args: {}, status: "running" }),
    );
    expect(s.reasoningBlocks["r"]?.collapsed).toBe(true);
  });

  it("HITL: request pauses run, response resumes; cancellation resolves open gates", () => {
    let s = reduceAvrelEvent(createInitialState(), ev("run.start", 1, { input_message_id: "m" }));
    s = reduceAvrelEvent(
      s,
      ev("hitl.approval_request", 2, { request_id: "h1", tool_name: "t", args: {} }),
    );
    expect(s.runs["run_test"]?.status).toBe("awaiting_input");
    s = reduceAvrelEvent(
      s,
      ev("hitl.question_request", 3, { request_id: "h2", kind: "multi", title: "Q" }),
    );
    // duplicate announcement keeps state
    s = reduceAvrelEvent(
      s,
      ev("hitl.approval_request", 4, { request_id: "h1", tool_name: "t", args: { x: 1 } }),
    );
    expect(s.runs["run_test"]?.hitlRequestIds).toEqual(["h1", "h2"]);
    s = reduceAvrelEvent(s, ev("hitl.response", 5, { request_id: "h1", decision: "approved" }));
    expect(s.runs["run_test"]?.status).toBe("awaiting_input");
    s = reduceAvrelEvent(
      s,
      ev("hitl.response", 6, { request_id: "h2", decision: "answered", answers: { a: 1 } }),
    );
    expect(s.runs["run_test"]?.status).toBe("running");
    expect(s.hitlRequests["h2"]?.answers).toEqual({ a: 1 });

    let c = reduceAvrelEvent(createInitialState(), ev("run.start", 1, { input_message_id: "m" }));
    c = reduceAvrelEvent(
      c,
      ev("hitl.approval_request", 2, { request_id: "h3", tool_name: "t", args: {} }),
    );
    c = reduceAvrelEvent(c, ev("run.end", 3, { status: "cancelled" }));
    expect(c.hitlRequests["h3"]?.status).toBe("resolved");
    expect(c.runs["run_test"]?.status).toBe("cancelled");
    expect(c.threads["thread_test"]?.activeRunId).toBeNull();
  });

  it("records a response for an unknown request", () => {
    const s = reduceAvrelEvent(
      createInitialState(),
      ev("hitl.response", 1, { request_id: "ghost", decision: "denied", actor: "tab2" }),
    );
    expect(s.hitlRequests["ghost"]?.decision).toBe("denied");
    expect(s.hitlRequests["ghost"]?.actor).toBe("tab2");
  });

  it("links a child run discovered via subagent.status before its run.start", () => {
    let s = reduceAvrelEvent(
      createInitialState(),
      ev(
        "text.delta",
        1,
        { message_id: "child_msg", delta: "hi" },
        { run_id: "child", parent_run_id: "root" },
      ),
    );
    expect(s.runs["child"]?.parentRunId).toBe("root");
    s = reduceAvrelEvent(
      createInitialState(),
      ev("text.delta", 1, { message_id: "x", delta: "y" }, { run_id: "orphan" }),
    );
    s = reduceAvrelEvent(
      s,
      ev(
        "subagent.status",
        2,
        {
          subagent_id: "s",
          name: "n",
          status: "spawned",
          child_run_id: "orphan",
        },
        { run_id: "root" },
      ),
    );
    expect(s.runs["orphan"]?.parentRunId).toBe("root");
    expect(s.threads["thread_test"]?.runIds).toEqual(["root"]);
  });

  it("tracks citations whose message has not arrived yet", () => {
    const s = reduceAvrelEvent(
      createInitialState(),
      ev("citation.add", 1, {
        citation_id: "c1",
        message_id: "later",
        index: 1,
        source_url: "https://example.com",
        title: "t",
        snippet: "s",
      }),
    );
    expect(s.citations["c1"]?.messageId).toBe("later");
  });
});

describe("createAvrelStore", () => {
  it("notifies subscribers and supports optimistic HITL locking with rollback", () => {
    const store = createAvrelStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.applyEvent(ev("run.start", 1, { input_message_id: "m" }));
    store.applyEvent(ev("hitl.approval_request", 2, { request_id: "h", tool_name: "t", args: {} }));
    expect(listener).toHaveBeenCalledTimes(2);

    expect(store.setHitlSubmitting("missing")).toBe(false);
    expect(store.setHitlSubmitting("h", { decision: "approved" })).toBe(true);
    expect(store.getSnapshot().hitlRequests["h"]?.submissionState).toBe("submitting");
    // double click is locked out
    expect(store.setHitlSubmitting("h")).toBe(false);

    store.setHitlError("h", "network down");
    expect(store.getSnapshot().hitlRequests["h"]?.submissionState).toBe("error");
    expect(store.getSnapshot().hitlRequests["h"]?.error).toBe("network down");
    // retry allowed from error
    expect(store.setHitlSubmitting("h")).toBe(true);
    store.setHitlError("h", "again");
    // error ignored when not submitting
    store.setHitlError("h", "ignored");
    expect(store.getSnapshot().hitlRequests["h"]?.error).toBe("again");

    store.setHitlConflict("h");
    const h = store.getSnapshot().hitlRequests["h"];
    expect(h?.submissionState).toBe("resolved");
    expect(h?.status).toBe("resolved");
    expect(store.getSnapshot().runs["run_test"]?.status).toBe("running");
    store.setHitlConflict("h");
    expect(store.setHitlSubmitting("h")).toBe(false);
    store.setHitlError("h", "late");
    expect(store.getSnapshot().hitlRequests["h"]?.submissionState).toBe("resolved");

    unsubscribe();
    const calls = listener.mock.calls.length;
    store.setTransportStatus("open");
    expect(listener.mock.calls.length).toBe(calls);
  });

  it("server hitl.response resolves an optimistic submission", () => {
    const store = createAvrelStore();
    store.applyEvent(ev("run.start", 1, { input_message_id: "m" }));
    store.applyEvent(ev("hitl.approval_request", 2, { request_id: "h", tool_name: "t", args: {} }));
    store.setHitlSubmitting("h");
    expect(
      store.applyEvent(ev("hitl.response", 3, { request_id: "h", decision: "approved" })),
    ).toBe("applied");
    expect(store.getSnapshot().hitlRequests["h"]?.submissionState).toBe("resolved");
    expect(
      store.applyEvent(ev("hitl.response", 3, { request_id: "h", decision: "approved" })),
    ).toBe("duplicate");
  });

  it("conflict keeps run awaiting while another gate is pending", () => {
    const store = createAvrelStore();
    store.applyEvent(ev("run.start", 1, { input_message_id: "m" }));
    store.applyEvent(
      ev("hitl.approval_request", 2, { request_id: "h1", tool_name: "t", args: {} }),
    );
    store.applyEvent(
      ev("hitl.approval_request", 3, { request_id: "h2", tool_name: "t", args: {} }),
    );
    store.setHitlConflict("h1");
    expect(store.getSnapshot().runs["run_test"]?.status).toBe("awaiting_input");
    store.setHitlConflict("unknown");
  });

  it("invokes onSequenceGap and keeps server snapshot stable", () => {
    const onSequenceGap = vi.fn();
    const store = createAvrelStore({ onSequenceGap, seenEventIdsCapacity: 5 });
    const server = store.getServerSnapshot();
    store.applyEvents([
      ev("run.start", 1, { input_message_id: "m" }),
      ev("text.delta", 3, { message_id: "a", delta: "x" }),
    ]);
    expect(onSequenceGap).toHaveBeenCalledWith(
      expect.objectContaining({ expectedSeq: 2, receivedSeq: 3 }),
    );
    expect(store.getServerSnapshot()).toBe(server);
    expect(server.runs).toEqual({});
  });

  it("records local user messages, steering, and resets", () => {
    const store = createAvrelStore();
    store.addUserMessage("thread_test", "u1", "hello");
    store.addUserMessage("thread_test", "u1", "ignored");
    store.addUserMessage("other", "u2", "second thread");
    expect(store.getSnapshot().messages["u1"]?.content).toBe("hello");
    store.applyEvent(ev("run.start", 1, { input_message_id: "u1" }));
    expect(store.getSnapshot().messages["u1"]?.content).toBe("hello");
    expect(store.getSnapshot().messageOrderByThread["thread_test"]).toEqual(["u1"]);
    store.addSteering("run_test", "focus on tests");
    store.addSteering("new_run", "x");
    expect(store.getSnapshot().runs["run_test"]?.steering).toEqual(["focus on tests"]);
    store.setTransportStatus("open");
    store.setTransportStatus("open");
    store.reset();
    expect(store.getSnapshot().messages).toEqual({});
    expect(store.getSnapshot().transportStatus).toBe("open");
  });
});
