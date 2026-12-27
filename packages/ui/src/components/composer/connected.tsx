"use client";

import { useAvrelContext, useAvrelSelector, type AvrelStoreState } from "@avrel/adapters";
import { parseAvrelAction, type AttachmentRef } from "@avrel/protocol";
import { forwardRef, useCallback, useState } from "react";

import {
  Composer,
  type AttachmentItem,
  type ComposerPayload,
  type ComposerProps,
} from "./index.js";

export interface ConnectedComposerProps extends Omit<
  ComposerProps,
  "onSend" | "onStop" | "isRunning"
> {
  threadId?: string;
  metadata?: Record<string, unknown>;
  /** Upload a local file and return the protocol attachment reference. */
  uploadAttachment?: (attachment: AttachmentItem) => Promise<AttachmentRef>;
  onSent?: (runId: string) => void;
  onSendError?: (error: Error) => void;
}

let counter = 0;
function createMessageId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `msg_${globalThis.crypto.randomUUID()}`;
  }
  counter++;
  return `msg_${Date.now().toString(36)}_${counter}`;
}

export const ConnectedComposer = forwardRef<HTMLFormElement, ConnectedComposerProps>(
  function ConnectedComposer(
    { threadId: threadIdProp, metadata, uploadAttachment, onSent, onSendError, ...props },
    ref,
  ) {
    const { store, transport, threadId: contextThreadId, onError } = useAvrelContext();
    const threadId = threadIdProp ?? contextThreadId;
    const [pending, setPending] = useState(false);
    const [cancelError, setCancelError] = useState<string | null>(null);

    const selectActive = useCallback(
      (state: AvrelStoreState) => {
        const id = state.threads[threadId]?.activeRunId;
        if (!id) return null;
        const run = state.runs[id];
        if (!run) return null;
        switch (run.status) {
          case "pending":
          case "running":
          case "awaiting_input":
            return id;
          case "completed":
          case "cancelled":
          case "error":
            return null;
        }
      },
      [threadId],
    );
    const activeRunId = useAvrelSelector(selectActive);

    const send = async (payload: ComposerPayload) => {
      setCancelError(null);
      try {
        if (!transport) throw new Error("No transport is connected. Your draft was kept.");
        const attachments: AttachmentRef[] = [];
        for (const attachment of payload.attachments) {
          if (uploadAttachment) {
            attachments.push(await uploadAttachment(attachment));
          } else {
            attachments.push({
              id: attachment.id,
              name: attachment.name,
              ...(attachment.type ? { mime_type: attachment.type } : {}),
              ...(attachment.url ? { url: attachment.url } : {}),
              ...(attachment.size !== undefined ? { size_bytes: attachment.size } : {}),
            });
          }
        }
        const id = createMessageId();
        const action = parseAvrelAction({
          type: "run.create",
          thread_id: threadId,
          message: {
            id,
            content: payload.content,
            ...(attachments.length > 0 ? { attachments } : {}),
          },
          ...(metadata ? { metadata } : {}),
        });
        if (action.type !== "run.create") throw new Error("Invalid message action.");
        setPending(true);
        store.addUserMessage(threadId, id, payload.content);
        const result = await transport.createRun({
          thread_id: action.thread_id,
          message: action.message,
          ...(action.metadata ? { metadata: action.metadata } : {}),
        });
        onSent?.(result.runId);
      } catch (reason) {
        const error = reason instanceof Error ? reason : new Error("Unable to send message.");
        onError?.({ message: error.message });
        onSendError?.(error);
        throw error;
      } finally {
        setPending(false);
      }
    };

    const stop = async () => {
      const current = selectActive(store.getSnapshot());
      if (!current || !transport) return;
      try {
        const action = parseAvrelAction({ type: "run.cancel", run_id: current });
        if (action.type === "run.cancel") await transport.cancelRun(action.run_id);
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : "Unable to stop the run.";
        setCancelError(message);
        onError?.({ message });
      }
    };

    return (
      <Composer
        {...props}
        ref={ref}
        onSend={send}
        onStop={() => void stop()}
        isRunning={pending || activeRunId !== null}
        error={props.error ?? cancelError}
      />
    );
  },
);
