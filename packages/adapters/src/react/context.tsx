"use client";

import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { createAvrelStore, type AvrelStore } from "../store/store.js";
import type { SequenceGap } from "../store/state.js";
import { createSseTransport } from "../transports/sse.js";
import { createWsTransport, type WebSocketFactory } from "../transports/ws.js";
import type { AvrelTransport, TransportError } from "../transports/types.js";

export interface AvrelAgentConfig {
  /** Existing store to bind; a new one is created when omitted. */
  store?: AvrelStore;
  /** Existing transport to bind (e.g. `createReplayTransport`). Overrides `baseUrl`/`transport`. */
  transportInstance?: AvrelTransport;
  baseUrl?: string;
  transport?: "sse" | "ws";
  threadId?: string;
  headers?: Record<string, string> | (() => Record<string, string>);
  credentials?: RequestCredentials;
  webSocketFactory?: WebSocketFactory;
  onError?: (error: TransportError) => void;
  onSequenceGap?: (gap: SequenceGap) => void;
}

export interface AvrelContextValue {
  store: AvrelStore;
  transport: AvrelTransport | null;
  threadId: string;
  onError?: (error: TransportError) => void;
}

export const AvrelContext = createContext<AvrelContextValue | null>(null);

let threadCounter = 0;
export function generateId(prefix: string): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === "function") return `${prefix}_${c.randomUUID()}`;
  threadCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${threadCounter}`;
}

/** Build the transport described by a config (replay/custom instance wins). */
export function createTransportFromConfig(
  config: AvrelAgentConfig,
  threadId: string,
): AvrelTransport | null {
  if (config.transportInstance) return config.transportInstance;
  if (config.baseUrl === undefined) return null;
  if (config.transport === "ws") {
    return createWsTransport({
      baseUrl: config.baseUrl,
      threadId,
      ...(config.webSocketFactory ? { webSocketFactory: config.webSocketFactory } : {}),
    });
  }
  return createSseTransport({
    baseUrl: config.baseUrl,
    ...(config.headers !== undefined ? { headers: config.headers } : {}),
    ...(config.credentials !== undefined ? { credentials: config.credentials } : {}),
  });
}

export interface AvrelProviderProps extends AvrelAgentConfig {
  children?: ReactNode;
}

/**
 * Provides a shared Avrel store + transport to descendant hooks (FR-ADP-02).
 * Creates them once per mount; pass `store`/`transportInstance` for tests and replay mode.
 */
export function AvrelProvider(props: AvrelProviderProps): ReactNode {
  const { children, ...config } = props;
  const [value] = useState<AvrelContextValue>(() => {
    const threadId = config.threadId ?? generateId("thread");
    const store =
      config.store ??
      createAvrelStore(config.onSequenceGap ? { onSequenceGap: config.onSequenceGap } : {});
    return {
      store,
      transport: createTransportFromConfig(config, threadId),
      threadId,
      ...(config.onError ? { onError: config.onError } : {}),
    };
  });
  const ownsTransport = config.store === undefined && config.transportInstance === undefined;
  useEffect(() => {
    return () => {
      if (ownsTransport) value.transport?.close();
    };
  }, [ownsTransport, value]);
  return createElement(AvrelContext.Provider, { value }, children);
}

/** Read the provider value; throws outside `<AvrelProvider>`. */
export function useAvrelContext(): AvrelContextValue {
  const ctx = useContext(AvrelContext);
  if (!ctx) throw new Error("Avrel hooks must be used inside <AvrelProvider>");
  return ctx;
}

export function useOptionalAvrelContext(): AvrelContextValue | null {
  return useContext(AvrelContext);
}

export function useStableConfig<T>(value: T): T {
  return useMemo(() => value, [value]);
}
