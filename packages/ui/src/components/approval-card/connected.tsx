"use client";

import { forwardRef, useMemo } from "react";

import {
  hitlDecision,
  hitlSubmissionState,
  useConnectedHitl,
  type ConnectedScope,
} from "../../lib/connected.js";
import { ApprovalCard, type ApprovalCardProps, type ApprovalDecision } from "./index.js";

export interface ConnectedApprovalCardProps
  extends Omit<ApprovalCardProps, "request" | "onApprove" | "onDeny">, ConnectedScope {
  requestId?: string;
}

const KINDS = ["approval"] as const;

export const ConnectedApprovalCard = forwardRef<HTMLElement, ConnectedApprovalCardProps>(
  function ConnectedApprovalCard({ requestId, runId, threadId, ...props }, ref) {
    const { request, respond } = useConnectedHitl(requestId, KINDS, {
      ...(runId !== undefined ? { runId } : {}),
      ...(threadId !== undefined ? { threadId } : {}),
    });
    const mapped = useMemo(
      () =>
        request
          ? {
              id: request.id,
              tool_name: request.toolName ?? "tool",
              title: request.title,
              description: request.description,
              args: request.editedArgs ?? request.args ?? {},
              editable_fields: request.editableFields,
              expires_at: request.expiresAt,
            }
          : null,
      [request],
    );
    if (!request || !mapped) return null;
    const decision = hitlDecision(request);
    let mappedDecision: ApprovalDecision | undefined;
    if (decision === "approved" || decision === "edited") mappedDecision = "approved";
    else if (decision === "denied") mappedDecision = "denied";
    else if (decision === "expired") mappedDecision = "expired";
    else if (decision === "answered") mappedDecision = "resolved";

    const state = hitlSubmissionState(request);
    return (
      <ApprovalCard
        key={request.id}
        {...props}
        ref={ref}
        request={mapped}
        submissionState={state}
        error={request.error}
        {...(state === "resolved" && mappedDecision ? { decision: mappedDecision } : {})}
        onApprove={async (edited) => {
          if (edited) {
            await respond({
              decision: "edited",
              edited_args: edited,
            });
          } else {
            await respond({ decision: "approved" });
          }
        }}
        onDeny={async (reason) => {
          await respond({ decision: "denied", ...(reason ? { comment: reason } : {}) });
        }}
      />
    );
  },
);
