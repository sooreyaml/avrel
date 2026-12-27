import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { parseAvrelEvent, type AvrelEvent } from "@avrel/protocol";

export const FIXTURES_DIR = resolve(__dirname, "../../../fixtures");

export const FIXTURE_NAMES = [
  "pr-code-review",
  "deep-research-citations",
  "incident-triage-form",
  "edge-cases",
] as const;

export function loadFixture(name: string): AvrelEvent[] {
  const text = readFileSync(resolve(FIXTURES_DIR, `${name}.jsonl`), "utf8");
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => parseAvrelEvent(JSON.parse(l) as unknown));
}

let counter = 0;
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Deterministic ULID-shaped id for synthetic test events. */
export function testEventId(): string {
  counter += 1;
  let n = counter;
  let out = "";
  for (let i = 0; i < 16; i += 1) {
    out = CROCKFORD[n % 32] + out;
    n = Math.floor(n / 32);
  }
  return `01JTEST000` + out;
}

export function ev<T extends AvrelEvent["type"]>(
  type: T,
  seq: number,
  payload: Extract<AvrelEvent, { type: T }>["payload"],
  extra: Partial<Pick<AvrelEvent, "run_id" | "thread_id" | "parent_run_id" | "event_id">> = {},
): AvrelEvent {
  return {
    v: 1,
    event_id: extra.event_id ?? testEventId(),
    seq,
    ts: new Date(Date.UTC(2026, 11, 27, 0, 0, seq)).toISOString(),
    thread_id: extra.thread_id ?? "thread_test",
    run_id: extra.run_id ?? "run_test",
    ...(extra.parent_run_id !== undefined ? { parent_run_id: extra.parent_run_id } : {}),
    type,
    payload,
  } as AvrelEvent;
}
