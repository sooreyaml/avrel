"use client";

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";

import { createAvrelStore, type AvrelStore } from "../store/store.js";
import type { HitlSubmission } from "../store/state.js";
import type { AvrelRunStatus, AvrelStoreState, TransportStatus } from "../store/state.js";
import {
  AvrelContext,
  createTransportFromConfig,
  generateId,
  useOptionalAvrelContext,
  type AvrelAgentConfig,
} from "./context.js";
import type { AvrelTransport, HitlSubmitPayload } from "../transports/types.js";
import { isConflictError } from "../transports/types.js";

export interface UseAvrelAgentOptions extends AvrelAgentConfig {
  /** Connect the transport on mount (default true). */
  autoConnect?: boolean;
}

export interface SendMessageInput {
  content: string;
  id?: string;
  attachments?: Array<{
    id: string;
    name?: string;
    mime_type?: string;
    url?: string;
    size_bytes?: number;
  }>;
  metadata?: Record<string, unknown>;
}

export interface UseAvrelAgentResult {
  state: AvrelStoreState;
  status: AvrelRunStatus | "idle";
  transportStatus: TransportStatus;
  activeRunId: string | null;
  threadId: string;
  store: AvrelStore;
  transport: AvrelTransport | null;
  sendMessage: (input: string | SendMessageInput) => Promise<string | null>;
  respondHitl: (
    requestId: string,
    payload: HitlSubmitPayload,
  ) => Promise<"ok" | "conflict" | "error" | "locked">;
  cancelRun: (runId?: string, reason?: string) => Promise<void>;
  steerRun: (instruction: string, runId?: string) => Promise<void>;
  reconnect: () => void;
  resetThread: () => void;
}

/**
 * Main agent hook (FR-ADP-02). Works standalone (creates its own store/transport) or inside
 * `<AvrelProvider>`. Subscribes to the external store via `useSyncExternalStore` (React 18 + 19, SSR-safe).
 */
export function useAvrelAgent(options: UseAvrelAgentOptions = {}): UseAvrelAgentResult {
  const parent = useOptionalAvrelContext();
  const ownRef = useRef<{
    store: AvrelStore;
    transport: AvrelTransport | null;
    threadId: string;
  } | null>(null);
  if (!parent && ownRef.current === null) {
    const threadId = options.threadId ?? generateId("thread");
    ownRef.current = {
      store:
        options.store ??
        createAvrelStore(options.onSequenceGap ? { onSequenceGap: options.onSequenceGap } : {}),
      transport: createTransportFromConfig(options, threadId),
      threadId,
    };
  }
  const binding = parent ?? ownRef.current;
  if (!binding) throw new Error("useAvrelAgent could not resolve a store");
  const { store, transport, threadId } = binding;
  const onError = options.onError ?? parent?.onError;

  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);

  const connectedRef = useRef(false);
  useEffect(() => {
    if (!transport || options.autoConnect === false || connectedRef.current) return;
    connectedRef.current = true;
    transport.connect({
      onEvent: (event) => {
        store.applyEvent(event);
      },
      onStatusChange: (next) => {
        store.setTransportStatus(next);
      },
      onError: (error) => {
        onError?.(error);
      },
    });
    return () => {
      connectedRef.current = false;
      transport.close();
    };
  }, [transport, store]);

  const thread = state.threads[threadId];
  const activeRunId = thread?.activeRunId ?? null;
  const latestRunId = thread?.runIds[thread.runIds.length - 1] ?? null;
  const statusRunId = activeRunId ?? latestRunId;
  const status: AvrelRunStatus | "idle" = statusRunId
    ? (state.runs[statusRunId]?.status ?? "idle")
    : "idle";

  const sendMessage = useCallback(
    async (input: string | SendMessageInput): Promise<string | null> => {
      const message = typeof input === "string" ? { content: input } : input;
      const id = message.id ?? generateId("msg");
      store.addUserMessage(threadId, id, message.content);
      if (!transport) return null;
      try {
        const result = await transport.createRun({
          thread_id: threadId,
          message: {
            id,
            content: message.content,
            ...(message.attachments ? { attachments: message.attachments } : {}),
          },
          ...(message.metadata ? { metadata: message.metadata } : {}),
        });
        return result.runId;
      } catch (error) {
        onError?.({ message: error instanceof Error ? error.message : "sendMessage failed" });
        return null;
      }
    },
    [store, transport, threadId, onError],
  );

  const respondHitl = useCallback(
    async (requestId: string, payload: HitlSubmitPayload) => {
      if (!store.setHitlSubmitting(requestId, payload as HitlSubmission)) return "locked" as const;
      if (!transport) return "ok" as const;
      try {
        const result = await transport.submitHitl(requestId, payload);
        if (result.conflict) {
          store.setHitlConflict(requestId);
          return "conflict" as const;
        }
        return "ok" as const;
      } catch (error) {
        if (isConflictError(error)) {
          store.setHitlConflict(requestId);
          return "conflict" as const;
        }
        const message = error instanceof Error ? error.message : "HITL submission failed";
        store.setHitlError(requestId, message);
        onError?.({ message });
        return "error" as const;
      }
    },
    [store, transport, onError],
  );

  const cancelRun = useCallback(
    async (runId?: string, reason?: string) => {
      const target = runId ?? activeRunId ?? latestRunId;
      if (!target || !transport) return;
      try {
        await transport.cancelRun(target, reason);
      } catch (error) {
        onError?.({ message: error instanceof Error ? error.message : "cancelRun failed" });
      }
    },
    [transport, activeRunId, latestRunId, onError],
  );

  const steerRun = useCallback(
    async (instruction: string, runId?: string) => {
      const target = runId ?? activeRunId ?? latestRunId;
      if (!target || !transport) return;
      store.addSteering(target, instruction);
      try {
        await transport.steerRun(target, instruction);
      } catch (error) {
        onError?.({ message: error instanceof Error ? error.message : "steerRun failed" });
      }
    },
    [transport, store, activeRunId, latestRunId, onError],
  );

  const reconnect = useCallback(() => {
    transport?.reconnect();
  }, [transport]);

  const resetThread = useCallback(() => {
    store.reset();
  }, [store]);

  return useMemo(
    () => ({
      state,
      status,
      transportStatus: state.transportStatus,
      activeRunId,
      threadId,
      store,
      transport,
      sendMessage,
      respondHitl,
      cancelRun,
      steerRun,
      reconnect,
      resetThread,
    }),
    [
      state,
      status,
      activeRunId,
      threadId,
      store,
      transport,
      sendMessage,
      respondHitl,
      cancelRun,
      steerRun,
      reconnect,
      resetThread,
    ],
  );
}

export { AvrelContext };
