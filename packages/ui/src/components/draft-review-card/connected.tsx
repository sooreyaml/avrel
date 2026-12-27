"use client";

import type { HitlRequestState } from "@avrel/adapters";
import { forwardRef, useMemo } from "react";

import {
  hitlDecision,
  hitlSubmissionState,
  useConnectedHitl,
  type ConnectedScope,
} from "../../lib/connected.js";
import { isRecord, put } from "../../lib/interaction.js";
import {
  DraftReviewCard,
  type AvrelDraftPayload,
  type DraftDecision,
  type DraftReviewCardProps,
} from "./index.js";

export interface ConnectedDraftReviewCardProps
  extends Omit<DraftReviewCardProps, "draft" | "onAccept" | "onReject">, ConnectedScope {
  requestId?: string;
}

const KINDS = ["approval"] as const;
const hasDraft = (request: HitlRequestState) => request.draft !== null;

export const ConnectedDraftReviewCard = forwardRef<HTMLElement, ConnectedDraftReviewCardProps>(
  function ConnectedDraftReviewCard({ requestId, runId, threadId, ...props }, ref) {
    const { request, respond } = useConnectedHitl(
      requestId,
      KINDS,
      {
        ...(runId !== undefined ? { runId } : {}),
        ...(threadId !== undefined ? { threadId } : {}),
      },
      hasDraft,
    );
    const draft = useMemo<AvrelDraftPayload | null>(() => {
      if (!request?.draft) return null;
      const edited = request.editedArgs?.draft;
      const source: AvrelDraftPayload = isRecord(edited)
        ? ({ ...request.draft, ...edited } as AvrelDraftPayload)
        : request.draft;
      const args = request.args ?? {};
      return {
        ...source,
        ...(typeof args.channel === "string" && source.channel === undefined
          ? { channel: args.channel }
          : {}),
        ...(typeof args.recipient === "string" && source.recipient === undefined
          ? { recipient: args.recipient }
          : {}),
      };
    }, [request]);
    if (!request || !draft) return null;

    const state = hitlSubmissionState(request);
    let decision: DraftDecision | undefined;
    if (state === "resolved") {
      const value = hitlDecision(request);
      if (value === "approved" || value === "edited") decision = "accepted";
      else if (value === "denied") decision = "rejected";
      else if (value === "expired") decision = "expired";
      else decision = "resolved";
    }

    return (
      <DraftReviewCard
        key={request.id}
        {...props}
        ref={ref}
        draft={draft}
        submissionState={state}
        error={request.error}
        expiresAt={request.expiresAt}
        {...(decision ? { decision } : {})}
        onAccept={async (content, edited) => {
          if (content === undefined && edited === undefined) {
            await respond({ decision: "approved" });
            return;
          }
          const updated: AvrelDraftPayload = edited ?? {
            ...draft,
            content: content ?? draft.content,
          };
          const args: Record<string, unknown> = {};
          for (const [key, value] of Object.entries(request.args ?? {})) put(args, key, value);
          put(args, "draft", { ...updated });
          await respond({ decision: "edited", edited_args: args });
        }}
        onReject={(reason) =>
          respond({ decision: "denied", ...(reason ? { comment: reason } : {}) })
        }
      />
    );
  },
);
