"use client";

import { useAvrelContext, useAvrelSelector, type AvrelStoreState } from "@avrel/adapters";
import { forwardRef, useCallback, useRef } from "react";

import { ThreadSidebar, type AvrelThreadSummary, type ThreadSidebarProps } from "./index.js";

export interface ConnectedThreadSidebarProps extends Omit<
  ThreadSidebarProps,
  "threads" | "onSelect" | "onCreate"
> {
  /** Optional host-provided thread list, for applications that persist conversation metadata. */
  threads?: readonly AvrelThreadSummary[];
  onSelect: (id: string) => void;
  onCreate: () => void;
}

function same(a: AvrelThreadSummary, b: AvrelThreadSummary): boolean {
  return (
    a.id === b.id &&
    a.title === b.title &&
    a.updatedAt === b.updatedAt &&
    a.status === b.status &&
    a.unread === b.unread
  );
}

export const ConnectedThreadSidebar = forwardRef<HTMLElement, ConnectedThreadSidebarProps>(
  function ConnectedThreadSidebar({ threads, activeId, ...props }, ref) {
    const { threadId } = useAvrelContext();
    const cache = useRef<AvrelThreadSummary[]>([]);

    const select = useCallback((state: AvrelStoreState): AvrelThreadSummary[] => {
      const next = state.threadOrder.flatMap((id): AvrelThreadSummary[] => {
        const thread = state.threads[id];
        if (!thread) return [];
        const ids = state.messageOrderByThread[id] ?? thread.messageIds;
        let title = "New conversation";
        for (const messageId of ids) {
          const message = state.messages[messageId];
          if (message?.role === "user" && message.content.trim()) {
            const text = message.content.trim().replace(/\s+/g, " ");
            title = text.length > 80 ? `${text.slice(0, 77)}…` : text;
            break;
          }
        }
        const runId = thread.runIds[thread.runIds.length - 1];
        const run = runId ? state.runs[runId] : undefined;
        const metadataTitle = run?.metadata?.title;
        if (typeof metadataTitle === "string" && metadataTitle.trim()) title = metadataTitle;
        const lastMessageId = ids[ids.length - 1];
        const lastMessage = lastMessageId ? state.messages[lastMessageId] : undefined;
        const updatedAt = run?.endedAt ?? run?.startedAt ?? lastMessage?.createdAt ?? null;
        let status: AvrelThreadSummary["status"] = "idle";
        if (run) {
          switch (run.status) {
            case "pending":
            case "running":
              status = "running";
              break;
            case "awaiting_input":
              status = "awaiting_input";
              break;
            case "error":
              status = "error";
              break;
            case "completed":
            case "cancelled":
              status = "idle";
              break;
          }
        }
        return [{ id, title, updatedAt, status }];
      });
      const previous = cache.current;
      if (
        previous.length === next.length &&
        previous.every((item, i) => {
          const other = next[i];
          return other !== undefined && same(item, other);
        })
      ) {
        return previous;
      }
      cache.current = next;
      return next;
    }, []);

    const derived = useAvrelSelector(select);
    return (
      <ThreadSidebar
        {...props}
        ref={ref}
        threads={threads ?? derived}
        activeId={activeId ?? threadId}
      />
    );
  },
);
