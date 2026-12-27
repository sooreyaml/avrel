"use client";

import type { ConnectorHealth } from "@avrel/protocol";
import { forwardRef } from "react";

import { cn } from "../../lib/cn.js";
import type { AvrelElementProps } from "../../lib/interaction.js";
import { Button } from "../../primitives/controls.js";
import { Popover, PopoverContent, PopoverTrigger } from "../../primitives/popover.js";
import { StatusBadge, type StatusTone } from "../../primitives/surface.js";

export type AvrelConnectorTransportStatus =
  "connected" | "connecting" | "reconnecting" | "degraded" | "offline";

export type { ConnectorHealth };

export interface ConnectorStatusBarProps extends AvrelElementProps {
  transportStatus: AvrelConnectorTransportStatus;
  transportKind?: "sse" | "ws";
  connectors?: readonly ConnectorHealth[];
  onReconnect?: () => void;
  reconnectAttempt?: number;
  latencyMs?: number;
}

const STATUS: Record<AvrelConnectorTransportStatus, { label: string; tone: StatusTone }> = {
  connected: { label: "Connected", tone: "success" },
  connecting: { label: "Connecting", tone: "running" },
  reconnecting: { label: "Reconnecting", tone: "warn" },
  degraded: { label: "Degraded", tone: "warn" },
  offline: { label: "Offline", tone: "error" },
};

const CONNECTOR: Record<ConnectorHealth["status"], { label: string; tone: StatusTone }> = {
  connected: { label: "Connected", tone: "success" },
  connecting: { label: "Connecting", tone: "running" },
  degraded: { label: "Degraded", tone: "warn" },
  offline: { label: "Offline", tone: "error" },
};

const EMPTY: readonly ConnectorHealth[] = [];

export const ConnectorStatusBar = forwardRef<HTMLDivElement, ConnectorStatusBarProps>(
  function ConnectorStatusBar(
    {
      transportStatus,
      transportKind,
      connectors = EMPTY,
      onReconnect,
      reconnectAttempt,
      latencyMs,
      className,
      ...rest
    },
    ref,
  ) {
    const status = STATUS[transportStatus];
    const healthy = connectors.filter((c) => c.status === "connected").length;
    const kind = transportKind === "sse" ? "SSE" : transportKind === "ws" ? "WebSocket" : null;

    return (
      <div
        {...rest}
        ref={ref as never}
        role="status"
        aria-live="polite"
        aria-label={rest["aria-label"] ?? "Connection status"}
        className={cn("avrel-connector-status-bar", className)}
        data-avrel-component="connector-status-bar"
        data-state={transportStatus}
      >
        <div className="avrel-connector-status-bar__transport">
          <StatusBadge
            tone={status.tone}
            pulse={transportStatus === "connecting" || transportStatus === "reconnecting"}
          >
            {kind ? `${kind} · ` : ""}
            {status.label}
          </StatusBadge>
          {transportStatus === "reconnecting" && reconnectAttempt !== undefined ? (
            <span className="avrel-connector-status-bar__detail">Attempt {reconnectAttempt}</span>
          ) : null}
          {latencyMs !== undefined ? (
            <span className="avrel-connector-status-bar__detail">{Math.round(latencyMs)} ms</span>
          ) : null}
        </div>
        <div className="avrel-connector-status-bar__actions">
          <Popover>
            <PopoverTrigger asChild>
              <Button size="sm" variant="ghost">
                Connectors {healthy}/{connectors.length}
              </Button>
            </PopoverTrigger>
            <PopoverContent
              aria-label="Connector health"
              className="avrel-connector-status-bar__popover"
            >
              <h3 className="avrel-connector-status-bar__popover-title">Connector health</h3>
              {connectors.length === 0 ? (
                <p className="avrel-panel-text">No connectors reported.</p>
              ) : (
                <ul className="avrel-connector-status-bar__list">
                  {connectors.map((connector) => {
                    const meta = CONNECTOR[connector.status];
                    return (
                      <li key={connector.id} className="avrel-connector-status-bar__connector">
                        <div className="avrel-connector-status-bar__connector-line">
                          <span className="avrel-connector-status-bar__name">
                            {connector.name || connector.id}
                          </span>
                          <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                        </div>
                        {connector.latency_ms !== undefined ? (
                          <span className="avrel-connector-status-bar__detail">
                            {Math.round(connector.latency_ms)} ms
                          </span>
                        ) : null}
                        {connector.message ? (
                          <span className="avrel-connector-status-bar__detail">
                            {connector.message}
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </PopoverContent>
          </Popover>
          {transportStatus !== "connected" ? (
            <Button
              size="sm"
              disabled={!onReconnect || transportStatus === "connecting"}
              onClick={onReconnect}
            >
              Reconnect
            </Button>
          ) : null}
        </div>
      </div>
    );
  },
);
