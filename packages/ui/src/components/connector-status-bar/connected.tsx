"use client";

import {
  useAvrelContext,
  useAvrelSelector,
  useAvrelTransportStatus,
  type AvrelStoreState,
  type TransportStatus,
} from "@avrel/adapters";
import { forwardRef, useCallback } from "react";

import { resolveRunId } from "../../lib/connected.js";
import {
  ConnectorStatusBar,
  type AvrelConnectorTransportStatus,
  type ConnectorStatusBarProps,
} from "./index.js";

export interface ConnectedConnectorStatusBarProps extends Omit<
  ConnectorStatusBarProps,
  "transportStatus"
> {
  threadId?: string;
  runId?: string;
}

export function mapTransportStatus(
  status: TransportStatus,
  runActive = false,
): AvrelConnectorTransportStatus {
  switch (status) {
    case "open":
      return "connected";
    case "connecting":
      return "connecting";
    case "reconnecting":
      return "reconnecting";
    case "degraded":
      return "degraded";
    case "idle":
      return "idle";
    case "closed":
      return runActive ? "offline" : "idle";
    case "error":
      return "offline";
  }
}

export const ConnectedConnectorStatusBar = forwardRef<
  HTMLDivElement,
  ConnectedConnectorStatusBarProps
>(function ConnectedConnectorStatusBar(
  { threadId, runId, connectors, onReconnect, transportKind, ...props },
  ref,
) {
  const context = useAvrelContext();
  const tid = threadId ?? context.threadId;
  const status = useAvrelTransportStatus();
  const selectConnectors = useCallback(
    (s: AvrelStoreState) => {
      const id = resolveRunId(s, tid, runId);
      return id ? s.runs[id]?.connectors : undefined;
    },
    [tid, runId],
  );
  const selectRunActive = useCallback(
    (s: AvrelStoreState) => {
      const id = resolveRunId(s, tid, runId);
      const runStatus = id ? s.runs[id]?.status : undefined;
      return runStatus === "pending" || runStatus === "running" || runStatus === "awaiting_input";
    },
    [tid, runId],
  );
  const stored = useAvrelSelector(selectConnectors);
  const runActive = useAvrelSelector(selectRunActive);
  const kind = context.transport?.kind;
  const derivedKind = transportKind ?? (kind === "sse" || kind === "ws" ? kind : undefined);
  const reconnect =
    onReconnect ?? (context.transport ? () => context.transport?.reconnect() : undefined);

  return (
    <ConnectorStatusBar
      {...props}
      ref={ref}
      transportStatus={mapTransportStatus(status, runActive)}
      {...(derivedKind ? { transportKind: derivedKind } : {})}
      {...((connectors ?? stored) ? { connectors: connectors ?? stored! } : {})}
      {...(reconnect ? { onReconnect: reconnect } : {})}
    />
  );
});
