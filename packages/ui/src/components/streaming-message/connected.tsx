"use client";

import { useAvrelCitations, useAvrelSelector, type AvrelStoreState } from "@avrel/adapters";
import { forwardRef, useCallback } from "react";

import { StreamingMessage, type StreamingMessageProps } from "./index.js";

export interface ConnectedStreamingMessageProps extends Omit<
  StreamingMessageProps,
  "content" | "isStreaming" | "citations"
> {
  messageId: string;
}

export const ConnectedStreamingMessage = forwardRef<HTMLElement, ConnectedStreamingMessageProps>(
  function ConnectedStreamingMessage({ messageId, ...props }, ref) {
    const select = useCallback((state: AvrelStoreState) => state.messages[messageId], [messageId]);
    const message = useAvrelSelector(select);
    const citations = useAvrelCitations(messageId);
    const runId = message?.runId ?? null;
    const selectError = useCallback(
      (state: AvrelStoreState) => (runId ? (state.runs[runId]?.error?.message ?? null) : null),
      [runId],
    );
    const error = useAvrelSelector(selectError);
    if (!message) return null;
    return (
      <StreamingMessage
        {...props}
        ref={ref}
        content={message.content}
        isStreaming={message.status === "streaming"}
        citations={citations}
        error={props.error ?? error}
      />
    );
  },
);
