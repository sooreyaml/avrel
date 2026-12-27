"use client";

import { forwardRef, useMemo } from "react";

import {
  hitlDecision,
  hitlSubmissionState,
  useConnectedHitl,
  type ConnectedScope,
} from "../../lib/connected.js";
import { InlineFormCard, type InlineFormCardProps } from "./index.js";

export interface ConnectedInlineFormCardProps
  extends Omit<InlineFormCardProps, "schema" | "onSubmit">, ConnectedScope {
  requestId?: string;
}

const KINDS = ["form"] as const;

export const ConnectedInlineFormCard = forwardRef<HTMLElement, ConnectedInlineFormCardProps>(
  function ConnectedInlineFormCard({ requestId, runId, threadId, ...props }, ref) {
    const { request, respond } = useConnectedHitl(requestId, KINDS, {
      ...(runId !== undefined ? { runId } : {}),
      ...(threadId !== undefined ? { threadId } : {}),
    });
    const schema = useMemo(() => {
      if (!request) return null;
      const base = request.schema ?? { type: "object" as const, properties: {} };
      return {
        ...base,
        ...(base.title === undefined && request.title ? { title: request.title } : {}),
        ...(base.description === undefined && request.description
          ? { description: request.description }
          : {}),
      };
    }, [request]);
    if (!request || !schema) return null;
    const expired = hitlDecision(request) === "expired";
    return (
      <InlineFormCard
        key={request.id}
        {...props}
        ref={ref}
        schema={schema}
        submissionState={expired ? "idle" : hitlSubmissionState(request)}
        error={request.error}
        expiresAt={expired ? "1970-01-01T00:00:00.000Z" : request.expiresAt}
        submittedValues={request.answers ?? request.submission?.answers ?? null}
        onSubmit={(answers) => respond({ decision: "answered", answers })}
      />
    );
  },
);
