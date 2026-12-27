import { createAvrelStore } from "@avrel/adapters";
import { createReplayTransport } from "@avrel/adapters/testing";
import type { AvrelEvent } from "@avrel/protocol";

let counter = 0;

export function event<T extends AvrelEvent["type"]>(
  type: T,
  seq: number,
  payload: Extract<AvrelEvent, { type: T }>["payload"],
  extra: { run_id?: string; thread_id?: string } = {},
): AvrelEvent {
  counter++;
  return {
    v: 1,
    type,
    event_id: "01JTEST" + String(counter).padStart(19, "0"),
    seq,
    ts: new Date(Date.UTC(2026, 11, 27, 0, 0, seq)).toISOString(),
    thread_id: extra.thread_id ?? "thread_1",
    run_id: extra.run_id ?? "run_1",
    payload,
  } as AvrelEvent;
}

export function setupConnected(events: AvrelEvent[] = []) {
  const store = createAvrelStore();
  store.applyEvents(events);
  const transport = createReplayTransport([], { speed: "step" });
  return { store, transport };
}

export function startRun(extra: { run_id?: string; thread_id?: string } = {}): AvrelEvent {
  return event("run.start", 1, { input_message_id: "input_" + (extra.run_id ?? "run_1") }, extra);
}
