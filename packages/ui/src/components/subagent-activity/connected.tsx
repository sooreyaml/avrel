"use client";

import type { AvrelStoreState, SubagentState } from "@avrel/adapters";
import { forwardRef } from "react";

import { useDerivedSelector, type ConnectedScope } from "../../lib/connected.js";
import { SubagentActivity, type AvrelSubagentNode, type SubagentActivityProps } from "./index.js";

export interface ConnectedSubagentActivityProps
  extends Omit<SubagentActivityProps, "subagents">, ConnectedScope {}

function collect(s: AvrelStoreState, tid: string, runId?: string): SubagentState[] {
  const all = Object.values(s.subagents).filter((item) => item.threadId === tid);
  if (runId === undefined) return all;
  const runs = new Set<string>([runId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const item of all) {
      if (runs.has(item.runId) && !runs.has(item.childRunId)) {
        runs.add(item.childRunId);
        changed = true;
      }
    }
  }
  return all.filter((item) => runs.has(item.runId));
}

export const ConnectedSubagentActivity = forwardRef<HTMLElement, ConnectedSubagentActivityProps>(
  function ConnectedSubagentActivity({ runId, threadId, ...props }, ref) {
    const nodes = useDerivedSelector(
      (s, tid) => {
        const items = collect(s, threadId ?? tid, runId);
        return [
          runId,
          threadId,
          ...items.flatMap((item) => [item, s.runs[item.childRunId]?.toolCallIds.length ?? 0]),
        ];
      },
      (s, tid): AvrelSubagentNode[] =>
        collect(s, threadId ?? tid, runId).map((item) => ({
          id: item.id,
          name: item.name,
          status: item.status,
          child_run_id: item.childRunId,
          // The emitting run owns the subagent; the envelope's parent describes that run.
          parent_run_id: item.runId,
          summary: item.summary,
          toolCount: s.runs[item.childRunId]?.toolCallIds.length ?? 0,
        })),
    );
    return <SubagentActivity {...props} ref={ref} subagents={nodes} />;
  },
);
