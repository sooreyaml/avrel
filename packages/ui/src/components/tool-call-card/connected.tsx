"use client";

import { useAvrelContext, useAvrelSelector, type AvrelStoreState } from "@avrel/adapters";
import { forwardRef, useCallback } from "react";

import { last, resolveRunId } from "../../lib/connected.js";
import { ToolCallCard, type ToolCallCardProps } from "./index.js";

export interface ConnectedToolCallCardProps extends Omit<ToolCallCardProps, "call"> {
  callId?: string;
  runId?: string;
  threadId?: string;
}

export const ConnectedToolCallCard = forwardRef<HTMLElement, ConnectedToolCallCardProps>(
  function ConnectedToolCallCard({ callId, runId, threadId, ...props }, ref) {
    const context = useAvrelContext();
    const tid = threadId ?? context.threadId;
    const select = useCallback(
      (s: AvrelStoreState) => {
        if (callId !== undefined) return s.toolCalls[callId];
        const run = resolveRunId(s, tid, runId);
        const id = run ? last(s.runs[run]?.toolCallIds ?? []) : undefined;
        return id ? s.toolCalls[id] : undefined;
      },
      [callId, runId, tid],
    );
    const call = useAvrelSelector(select);
    if (!call) return null;
    return <ToolCallCard key={call.id} {...props} ref={ref} call={call} />;
  },
);
