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

export function mapTransportStatus(status: TransportStatus): AvrelConnectorTransportStatus {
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
    case "closed":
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
  const select = useCallback(
    (s: AvrelStoreState) => {
      const id = resolveRunId(s, tid, runId);
      return id ? s.runs[id]?.connectors : undefined;
    },
    [tid, runId],
  );
  const stored = useAvrelSelector(select);
  const kind = context.transport?.kind;
  const derivedKind = transportKind ?? (kind === "sse" || kind === "ws" ? kind : undefined);
  const reconnect =
    onReconnect ?? (context.transport ? () => context.transport?.reconnect() : undefined);

  return (
    <ConnectorStatusBar
      {...props}
      ref={ref}
      transportStatus={mapTransportStatus(status)}
      {...(derivedKind ? { transportKind: derivedKind } : {})}
      {...((connectors ?? stored) ? { connectors: connectors ?? stored! } : {})}
      {...(reconnect ? { onReconnect: reconnect } : {})}
    />
  );
});
