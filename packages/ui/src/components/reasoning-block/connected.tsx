"use client";

import { forwardRef } from "react";

import {
  last,
  resolveRunId,
  useDerivedSelector,
  type ConnectedScope,
} from "../../lib/connected.js";
import { ReasoningBlock, type ReasoningBlockProps } from "./index.js";

export interface ConnectedReasoningBlockProps
  extends
    Omit<ReasoningBlockProps, "content" | "isThinking" | "durationMs" | "collapseSignal">,
    ConnectedScope {
  blockId?: string;
}

export const ConnectedReasoningBlock = forwardRef<HTMLElement, ConnectedReasoningBlockProps>(
  function ConnectedReasoningBlock({ blockId, runId, threadId, ...props }, ref) {
    const data = useDerivedSelector(
      (s, tid) => {
        const run = resolveRunId(s, threadId ?? tid, runId);
        const id = blockId ?? (run ? last(s.runs[run]?.reasoningBlockIds ?? []) : undefined);
        const block = id ? s.reasoningBlocks[id] : undefined;
        return [block, blockId, runId, threadId];
      },
      (s, tid) => {
        const run = resolveRunId(s, threadId ?? tid, runId);
        const id = blockId ?? (run ? last(s.runs[run]?.reasoningBlockIds ?? []) : undefined);
        return id ? s.reasoningBlocks[id] : undefined;
      },
    );
    if (!data) return null;
    return (
      <ReasoningBlock
        key={data.id}
        {...props}
        ref={ref}
        content={data.text}
        isThinking={data.status === "thinking"}
        durationMs={data.durationMs}
        collapseSignal={data.collapsed}
      />
    );
  },
);
