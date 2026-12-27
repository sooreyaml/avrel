import { parseJsonlEvents } from "@avrel/adapters/testing";
import type { AvrelEvent } from "@avrel/protocol";

export const SCENARIO_IDS = [
  "pr-code-review",
  "deep-research-citations",
  "incident-triage-form",
] as const;
export type ScenarioId = (typeof SCENARIO_IDS)[number];
export const DEFAULT_SCENARIO: ScenarioId = "pr-code-review";

export interface ScenarioDefinition {
  id: ScenarioId;
  title: string;
  shortTitle: string;
  description: string;
  prompt: string;
  features: readonly string[];
  file: string;
}

export const SCENARIOS: Record<ScenarioId, ScenarioDefinition> = {
  "pr-code-review": {
    id: "pr-code-review",
    title: "PR Code Review",
    shortTitle: "PR Code Review",
    description: "Follow a review agent from reasoning and tests to an approved code change.",
    prompt: "Review pull request #482 and propose a fix for any failing tests.",
    features: ["Reasoning", "Tool calls", "Approval", "Diff artifact"],
    file: "pr-code-review.jsonl",
  },
  "deep-research-citations": {
    id: "deep-research-citations",
    title: "Deep Research with Citations & Subagents",
    shortTitle: "Deep Research",
    description: "Watch nested research agents gather sources and write a cited answer.",
    prompt: "Compare server-sent events and WebSockets, including proxy buffering.",
    features: ["Planning", "Nested subagents", "Citations"],
    file: "deep-research-citations.jsonl",
  },
  "incident-triage-form": {
    id: "incident-triage-form",
    title: "Incident Triage with Inline Form",
    shortTitle: "Incident Triage",
    description: "Answer an incident form, narrow down the cause, and see a tool error recover.",
    prompt: "Help me triage the checkout service incident.",
    features: ["Inline form", "Questions", "Error recovery", "Reconnect"],
    file: "incident-triage-form.jsonl",
  },
};

export function resolveScenario(explicit?: string | null, saved?: string | null): ScenarioId {
  for (const candidate of [explicit, saved]) {
    if (candidate && (SCENARIO_IDS as readonly string[]).includes(candidate)) {
      return candidate as ScenarioId;
    }
  }
  return DEFAULT_SCENARIO;
}

export interface ScenarioTrace {
  id: ScenarioId;
  jsonl: string;
}

export function parseTrace(trace: ScenarioTrace): AvrelEvent[] {
  return parseJsonlEvents(trace.jsonl);
}
