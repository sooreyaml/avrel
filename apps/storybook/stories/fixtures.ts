import { createAvrelStore, type AvrelStoreState } from "@avrel/adapters";
import { parseJsonlEvents } from "@avrel/adapters/testing";
import type { AvrelEvent } from "@avrel/protocol";

import deepResearch from "../../../fixtures/deep-research-citations.jsonl?raw";
import edgeCases from "../../../fixtures/edge-cases.jsonl?raw";
import incident from "../../../fixtures/incident-triage-form.jsonl?raw";
import prReview from "../../../fixtures/pr-code-review.jsonl?raw";

export const fixtures = {
  deepResearch: parseJsonlEvents(deepResearch),
  edgeCases: parseJsonlEvents(edgeCases),
  incident: parseJsonlEvents(incident),
  prReview: parseJsonlEvents(prReview),
};

export function snapshot(events: readonly AvrelEvent[], count = events.length): AvrelStoreState {
  const store = createAvrelStore();
  store.applyEvents(events.slice(0, count));
  return store.getSnapshot();
}

export const states = {
  deepResearch: snapshot(fixtures.deepResearch),
  edgeCases: snapshot(fixtures.edgeCases),
  incident: snapshot(fixtures.incident),
  prReview: snapshot(fixtures.prReview),
};

export function required<T>(value: T | undefined | null, label = "fixture value"): T {
  if (value === undefined || value === null) throw new Error("Missing " + label);
  return value;
}

export const longText =
  "This is a deliberately long response that checks wrapping, spacing and readability. " +
  "Unbroken identifier: " +
  "avrel_".repeat(40) +
  "\n\n" +
  "Every component should remain usable on a narrow mobile screen.";

export const diff =
  "--- a/src/retry.ts\n+++ b/src/retry.ts\n@@ -1,3 +1,4 @@\n export function retry(attempt: number) {\n-  return attempt * 1000;\n+  const base = Math.min(attempt * 1000, 30000);\n+  return base;\n }";

export const citations = Object.values(states.deepResearch.citations).map((c) => ({
  id: c.id,
  index: c.index,
  title: c.title,
  sourceUrl: c.sourceUrl,
  snippet: c.snippet,
}));
