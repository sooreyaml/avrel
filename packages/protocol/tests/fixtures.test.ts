import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { AVREL_EVENT_TYPES, safeParseAvrelEvent, type AvrelEvent } from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const fixturesDir = resolve(here, "../../../fixtures");

const EXPECTED_FIXTURES = [
  "pr-code-review.jsonl",
  "deep-research-citations.jsonl",
  "incident-triage-form.jsonl",
  "edge-cases.jsonl",
];

const ULID = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

function readFixture(name: string): { line: number; raw: string }[] {
  return readFileSync(resolve(fixturesDir, name), "utf8")
    .split("\n")
    .map((raw, index) => ({ line: index + 1, raw }))
    .filter(({ raw }) => raw.trim().length > 0);
}

describe("canonical JSONL fixtures", () => {
  it("ships the four canonical fixtures", () => {
    const files = readdirSync(fixturesDir).filter((f) => f.endsWith(".jsonl"));
    expect(files.sort()).toEqual([...EXPECTED_FIXTURES].sort());
  });

  const covered = new Set<string>();

  describe.each(EXPECTED_FIXTURES)("%s", (name) => {
    const rows = readFixture(name);

    it("is non-empty", () => {
      expect(rows.length).toBeGreaterThan(0);
    });

    it("parses every line through @avrel/protocol with valid ULIDs", () => {
      for (const { line, raw } of rows) {
        const result = safeParseAvrelEvent(JSON.parse(raw) as unknown);
        expect(
          result.success,
          `${name}:${line} ${result.success ? "" : JSON.stringify(result.error.issues)}`,
        ).toBe(true);
        if (result.success) {
          expect(result.data.event_id, `${name}:${line}`).toMatch(ULID);
          covered.add(result.data.type);
        }
      }
    });

    it("keeps seq monotonic per run_id (except deliberate edge-case lines)", () => {
      const events = rows.map(({ raw }) => JSON.parse(raw) as AvrelEvent);
      const last = new Map<string, number>();
      const violations: string[] = [];
      for (const event of events) {
        const prev = last.get(event.run_id);
        if (prev !== undefined && event.seq <= prev) {
          violations.push(`${event.run_id}:${prev}->${event.seq}`);
        }
        last.set(event.run_id, Math.max(prev ?? 0, event.seq));
      }
      if (name === "edge-cases.jsonl") {
        expect(violations).toEqual(["run_edge_duplicate:2->2", "run_edge_gap:4->3"]);
      } else {
        expect(violations).toEqual([]);
        const ids = events.map((e) => e.event_id);
        expect(new Set(ids).size).toBe(ids.length);
      }
    });
  });

  it("covers all 15 canonical event types across the fixtures", () => {
    expect([...covered].sort()).toEqual([...AVREL_EVENT_TYPES].sort());
  });

  it("includes the documented edge cases", () => {
    const events = readFixture("edge-cases.jsonl").map(({ raw }) => JSON.parse(raw) as AvrelEvent);
    const runs = new Set(events.map((e) => e.run_id));
    for (const run of [
      "run_edge_duplicate",
      "run_edge_gap",
      "run_edge_bad_tool_json",
      "run_edge_denied",
      "run_edge_edited",
      "run_edge_expired",
      "run_edge_cancelled",
      "run_edge_stall",
    ]) {
      expect(runs.has(run), run).toBe(true);
    }
    const decisions = events
      .filter((e) => e.type === "hitl.response")
      .map((e) => (e.type === "hitl.response" ? e.payload.decision : ""));
    expect(decisions).toEqual(expect.arrayContaining(["denied", "edited", "expired"]));
    expect(events.some((e) => e.type === "run.end" && e.payload.status === "cancelled")).toBe(true);
    expect(
      events.some(
        (e) =>
          e.type === "tool.call" && typeof e.payload.args === "string" && !isJson(e.payload.args),
      ),
    ).toBe(true);
  });

  it("includes a 3-level nested subagent chain in the research fixture", () => {
    const events = readFixture("deep-research-citations.jsonl").map(
      ({ raw }) => JSON.parse(raw) as AvrelEvent,
    );
    const parent = new Map<string, string>();
    for (const event of events) {
      if (event.parent_run_id) parent.set(event.run_id, event.parent_run_id);
    }
    const depth = (run: string): number => {
      let d = 0;
      let current = run;
      while (parent.has(current)) {
        current = parent.get(current) as string;
        d += 1;
      }
      return d;
    };
    expect(Math.max(...[...parent.keys()].map(depth))).toBe(3);
  });
});

function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}
