import { describe, expect, it } from "vitest";

import { reduceAvrelEvent, reduceAvrelEvents } from "../src/store/reducer.js";
import { createInitialState } from "../src/store/state.js";
import { createAvrelStore } from "../src/store/store.js";
import { ev } from "./helpers.js";

describe("reducer branch coverage", () => {
  it("collapses reasoning when text arrives before the run exists, and tolerates missing runs", () => {
    const s = reduceAvrelEvent(
      createInitialState(),
      ev("text.delta", 1, { message_id: "a", delta: "hi" }),
    );
    expect(s.messages["a"]?.content).toBe("hi");
  });

  it("treats JSON strings that parse to non-objects as streaming args", () => {
    const s = reduceAvrelEvent(
      createInitialState(),
      ev("tool.call", 1, { call_id: "c", name: "n", args: "null", status: "pending" }),
    );
    expect(s.toolCalls["c"]?.argsState).toBe("streaming");
  });

  it("defaults reasoning status to thinking and keeps completed artifacts sealed", () => {
    let s = reduceAvrelEvent(
      createInitialState(),
      ev("reasoning.delta", 1, { block_id: "b", delta: "x" }),
    );
    expect(s.reasoningBlocks["b"]?.status).toBe("thinking");
    s = reduceAvrelEvents(s, [
      ev("artifact.open", 2, { artifact_id: "art", kind: "code", title: "t" }),
      ev("run.end", 3, { status: "completed" }),
    ]);
    expect(s.artifacts["art"]?.status).toBe("complete");
    s = reduceAvrelEvent(s, ev("run.end", 4, { status: "completed" }));
    expect(s.artifacts["art"]?.status).toBe("complete");
  });

  it("does not reopen a terminal run when a HITL request arrives late", () => {
    let s = reduceAvrelEvent(createInitialState(), ev("run.start", 1, { input_message_id: "m" }));
    s = reduceAvrelEvent(s, ev("run.end", 2, { status: "completed" }));
    s = reduceAvrelEvent(
      s,
      ev("hitl.approval_request", 3, { request_id: "late", tool_name: "t", args: {} }),
    );
    expect(s.runs["run_test"]?.status).toBe("completed");
  });

  it("updates an existing citation without duplicating it", () => {
    const citation = {
      citation_id: "c1",
      message_id: "a",
      index: 1,
      source_url: "https://example.com",
      title: "t",
      snippet: "s",
    };
    let s = reduceAvrelEvent(createInitialState(), ev("citation.add", 1, citation));
    s = reduceAvrelEvent(s, ev("citation.add", 2, { ...citation, title: "updated" }));
    expect(s.citations["c1"]?.title).toBe("updated");
    expect(s.runs["run_test"]?.citationIds).toEqual(["c1"]);
  });

  it("keeps an already-linked child run's parent", () => {
    let s = reduceAvrelEvent(
      createInitialState(),
      ev("run.start", 1, { input_message_id: "m" }, { run_id: "child", parent_run_id: "root" }),
    );
    s = reduceAvrelEvent(
      s,
      ev(
        "text.delta",
        2,
        { message_id: "a", delta: "x" },
        { run_id: "child", parent_run_id: "root" },
      ),
    );
    expect(s.runs["child"]?.parentRunId).toBe("root");
    expect(s.runs["root"]?.childRunIds).toEqual(["child"]);
  });

  it("links a user message created by run.start into an existing thread order once", () => {
    let s = reduceAvrelEvent(createInitialState(), ev("run.start", 1, { input_message_id: "u" }));
    s = reduceAvrelEvent(s, ev("run.start", 1, { input_message_id: "u" }, { run_id: "run_two" }));
    expect(s.messageOrderByThread["thread_test"]).toEqual(["u"]);
  });

  it("adopts a parent for a child run first seen without parent_run_id", () => {
    let s = reduceAvrelEvent(
      createInitialState(),
      ev("text.delta", 1, { message_id: "c", delta: "x" }, { run_id: "child" }),
    );
    expect(s.runs["child"]?.parentRunId).toBeNull();
    s = reduceAvrelEvent(
      s,
      ev(
        "text.delta",
        2,
        { message_id: "c", delta: "y" },
        { run_id: "child", parent_run_id: "root" },
      ),
    );
    expect(s.runs["child"]?.parentRunId).toBe("root");
    expect(s.threads["thread_test"]?.runIds).toEqual(["root"]);
  });

  it("handles text for a locally added user message whose run is unknown", () => {
    const store = createAvrelStore();
    store.addUserMessage("thread_test", "u_local", "draft");
    store.applyEvent(
      ev("text.delta", 1, { message_id: "u_local", delta: "!" }, { run_id: "run_later" }),
    );
    expect(store.getSnapshot().messages["u_local"]?.content).toBe("draft!");
  });

  it("rejects unknown event types instead of falling through", () => {
    const bogus = { ...ev("run.start", 1, { input_message_id: "m" }), type: "unknown.event" };
    expect(() => reduceAvrelEvent(createInitialState(), bogus as never)).toThrow(
      "Unhandled Avrel event",
    );
  });
});

describe("defensive branches", () => {
  it("does not duplicate ids already present in order arrays (inconsistent state)", () => {
    const base = createInitialState();
    const state = {
      ...base,
      threads: {
        thread_test: {
          id: "thread_test",
          runIds: ["run_test"],
          messageIds: ["ghost"],
          artifactIds: ["ghost_art"],
          activeRunId: null,
        },
      },
      threadOrder: ["thread_test"],
      runOrderByThread: { thread_test: ["run_test"] },
      messageOrderByThread: { thread_test: ["ghost"] },
      artifactOrderByThread: { thread_test: ["ghost_art"] },
    };
    let s = reduceAvrelEvent(state, ev("text.delta", 1, { message_id: "ghost", delta: "x" }));
    expect(s.messageOrderByThread["thread_test"]).toEqual(["ghost"]);
    s = reduceAvrelEvent(
      s,
      ev("artifact.open", 2, { artifact_id: "ghost_art", kind: "code", title: "t" }),
    );
    expect(s.artifactOrderByThread["thread_test"]).toEqual(["ghost_art"]);
    s = reduceAvrelEvent(
      s,
      ev("plan.update", 1, { plan_id: "p", steps: [] }, { run_id: "run_test" }),
    );
    expect(s.runOrderByThread["thread_test"]).toEqual(["run_test"]);
  });

  it("does not link a local user message (no run) to a run", () => {
    const store = createAvrelStore();
    store.addUserMessage("thread_test", "u1", "hello");
    store.applyEvent(ev("run.start", 1, { input_message_id: "u1" }));
    expect(store.getSnapshot().runs["run_test"]?.messageIds).toEqual([]);
  });

  it("parses streamed argument strings containing JSON objects", () => {
    const s = reduceAvrelEvent(
      createInitialState(),
      ev("tool.call", 1, { call_id: "c", name: "n", args: '{"a":1}', status: "running" }),
    );
    expect(s.toolCalls["c"]?.args).toEqual({ a: 1 });
    expect(s.toolCalls["c"]?.argsState).toBe("parsed");
  });
});
