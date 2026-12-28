"use client";

import {
  useAvrelContext,
  useAvrelMessages,
  useAvrelSelector,
  useAvrelTransportStatus,
  type CitationState,
  type MessageState,
} from "@avrel/adapters";
import { forwardRef, useCallback, useMemo, useRef } from "react";

import { MessageThread, type AvrelMessage, type MessageThreadProps } from "./index.js";

export interface ConnectedMessageThreadProps extends Omit<MessageThreadProps, "messages"> {
  threadId?: string;
}

interface CachedMessage {
  citations: CitationState[];
  error: string | null;
  value: AvrelMessage;
}

export const ConnectedMessageThread = forwardRef<HTMLDivElement, ConnectedMessageThreadProps>(
  function ConnectedMessageThread({ threadId: threadIdProp, ...props }, ref) {
    const { threadId: contextThreadId, transport } = useAvrelContext();
    const threadId = threadIdProp ?? contextThreadId;
    const messages = useAvrelMessages(threadId);
    const connectionStatus = useAvrelTransportStatus();

    const selectRuns = useCallback(
      (state: ReturnType<ReturnType<typeof useAvrelContext>["store"]["getSnapshot"]>) => {
        const thread = state.threads[threadId];
        const runs = (thread?.runIds ?? [])
          .map((id) => state.runs[id])
          .filter((r) => r !== undefined);
        return runs;
      },
      [threadId],
    );
    const runs = useAvrelSelector(selectRuns);
    const selectCitations = useCallback(
      (state: { citations: Record<string, CitationState> }) => state.citations,
      [],
    );
    const citations = useAvrelSelector(selectCitations);

    const cache = useRef(new WeakMap<MessageState, CachedMessage>());
    const mapped = useMemo(() => {
      const errors = new Map<string, string>();
      for (const run of runs) {
        if (run.error) {
          const last = run.messageIds[run.messageIds.length - 1];
          if (last) errors.set(last, run.error.message);
        }
      }
      return messages.map((message): AvrelMessage => {
        const list: CitationState[] = [];
        for (const id of message.citationIds) {
          const citation = citations[id];
          if (citation) list.push(citation);
        }
        list.sort((a, b) => a.index - b.index);
        const error = errors.get(message.id) ?? null;
        const cached = cache.current.get(message);
        if (
          cached &&
          cached.error === error &&
          cached.citations.length === list.length &&
          cached.citations.every((citation, index) => citation === list[index])
        ) {
          return cached.value;
        }
        const value: AvrelMessage =
          list.length === 0 && error === null
            ? message
            : {
                ...message,
                ...(list.length > 0 ? { citations: list } : {}),
                ...(error !== null ? { error } : {}),
              };
        cache.current.set(message, { citations: list, error, value });
        return value;
      });
    }, [messages, citations, runs]);

    const active = runs.some(
      (run) =>
        run.status === "pending" || run.status === "running" || run.status === "awaiting_input",
    );
    const latest = runs[runs.length - 1];
    const orphanError =
      latest?.error && latest.messageIds.length === 0 ? latest.error.message : null;
    const reconnect = useCallback(() => transport?.reconnect(), [transport]);
    const effectiveConnectionStatus =
      connectionStatus === "closed" && !active ? "idle" : connectionStatus;

    return (
      <MessageThread
        {...props}
        ref={ref}
        messages={mapped}
        isStreaming={props.isStreaming ?? active}
        connectionStatus={props.connectionStatus ?? effectiveConnectionStatus}
        onReconnect={props.onReconnect ?? reconnect}
        error={props.error ?? orphanError}
      />
    );
  },
);
