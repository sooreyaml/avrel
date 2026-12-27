"use client";

import { forwardRef, useMemo } from "react";

import { hitlSubmissionState, useConnectedHitl, type ConnectedScope } from "../../lib/connected.js";
import { QuestionCard, type AvrelQuestionRequest, type QuestionCardProps } from "./index.js";

export interface ConnectedQuestionCardProps
  extends Omit<QuestionCardProps, "request" | "onSubmit">, ConnectedScope {
  requestId?: string;
}

const KINDS = ["single", "multi", "stepped"] as const;

export const ConnectedQuestionCard = forwardRef<HTMLElement, ConnectedQuestionCardProps>(
  function ConnectedQuestionCard({ requestId, runId, threadId, ...props }, ref) {
    const { request, respond } = useConnectedHitl(requestId, KINDS, {
      ...(runId !== undefined ? { runId } : {}),
      ...(threadId !== undefined ? { threadId } : {}),
    });
    const mapped = useMemo<AvrelQuestionRequest | null>(() => {
      if (!request || request.kind === "approval" || request.kind === "form") return null;
      return {
        id: request.id,
        kind: request.kind,
        title: request.title ?? "Question",
        description: request.description,
        questions: request.questions,
        expires_at: request.expiresAt,
      };
    }, [request]);
    if (!request || !mapped) return null;
    return (
      <QuestionCard
        key={request.id}
        {...props}
        ref={ref}
        request={mapped}
        submissionState={hitlSubmissionState(request)}
        error={request.error}
        answers={request.answers ?? request.submission?.answers ?? null}
        onSubmit={(answers) => respond({ decision: "answered", answers })}
      />
    );
  },
);
