"use client";

import { useAvrelContext, useAvrelSelector, type AvrelStoreState } from "@avrel/adapters";
import { forwardRef, useCallback } from "react";

import { last, resolveRunId } from "../../lib/connected.js";
import { PlanTracker, type PlanTrackerProps } from "./index.js";

export interface ConnectedPlanTrackerProps extends Omit<PlanTrackerProps, "steps"> {
  planId?: string;
  runId?: string;
  threadId?: string;
}

const EMPTY: PlanTrackerProps["steps"] = [];

export const ConnectedPlanTracker = forwardRef<HTMLElement, ConnectedPlanTrackerProps>(
  function ConnectedPlanTracker({ planId, runId, threadId, ...props }, ref) {
    const context = useAvrelContext();
    const tid = threadId ?? context.threadId;
    const select = useCallback(
      (s: AvrelStoreState) => {
        if (planId !== undefined) return s.plans[planId];
        const run = resolveRunId(s, tid, runId);
        const id = run ? last(s.runs[run]?.planIds ?? []) : undefined;
        return id ? s.plans[id] : undefined;
      },
      [planId, runId, tid],
    );
    const plan = useAvrelSelector(select);
    return <PlanTracker {...props} ref={ref} steps={plan?.steps ?? EMPTY} />;
  },
);
