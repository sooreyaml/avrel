"use client";

import type { ConnectorHealth } from "@avrel/protocol";
import { forwardRef } from "react";

import { cn } from "../../lib/cn.js";
import type { AvrelElementProps } from "../../lib/interaction.js";
import { Button } from "../../primitives/controls.js";
import { Icon } from "../../primitives/icons.js";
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
    const isHealthy = transportStatus === "connected";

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
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className="avrel-connector-status-bar__pill">
              <span className="avrel-connector-status-bar__icons" aria-hidden="true">
                {Array.from({ length: Math.max(1, Math.min(3, connectors.length)) }).map((_, i) => (
                  <span key={i} className="avrel-connector-status-bar__icon-chip">
                    <Icon name="plug" size={11} />
                  </span>
                ))}
              </span>
              <span className="avrel-connector-status-bar__pill-text">
                Connectors {healthy}/{connectors.length}
              </span>
              <span
                className="avrel-connector-status-bar__dot"
                data-tone={status.tone}
                data-pulse={
                  transportStatus === "connecting" || transportStatus === "reconnecting"
                    ? "true"
                    : undefined
                }
                aria-hidden="true"
              />
            </button>
          </PopoverTrigger>
          <PopoverContent
            aria-label="Connector health"
            className="avrel-connector-status-bar__popover"
          >
            <div className="avrel-connector-status-bar__popover-head">
              <h3 className="avrel-connector-status-bar__popover-title">Connector health</h3>
              <StatusBadge
                tone={status.tone}
                pulse={transportStatus === "connecting" || transportStatus === "reconnecting"}
              >
                {kind ? `${kind} · ` : ""}
                {status.label}
              </StatusBadge>
            </div>
            {latencyMs !== undefined ? (
              <div className="avrel-connector-status-bar__meta-row">
                <span>Latency</span>
                <span className="avrel-connector-status-bar__mono">{Math.round(latencyMs)} ms</span>
              </div>
            ) : null}
            {connectors.length === 0 ? (
              <p className="avrel-panel-text">No connectors reported.</p>
            ) : (
              <ul className="avrel-connector-status-bar__list">
                {connectors.map((connector) => {
                  const meta = CONNECTOR[connector.status];
                  return (
                    <li key={connector.id} className="avrel-connector-status-bar__connector">
                      <span className="avrel-connector-status-bar__row-icon" aria-hidden="true">
                        <Icon name="plug" size={14} />
                      </span>
                      <div className="avrel-connector-status-bar__connector-body">
                        <div className="avrel-connector-status-bar__connector-line">
                          <span className="avrel-connector-status-bar__name">
                            {connector.name || connector.id}
                          </span>
                          <span className="avrel-connector-status-bar__connector-meta">
                            {connector.latency_ms !== undefined ? (
                              <span className="avrel-connector-status-bar__mono">
                                {Math.round(connector.latency_ms)} ms
                              </span>
                            ) : null}
                            <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                          </span>
                        </div>
                        {connector.message ? (
                          <span className="avrel-connector-status-bar__detail">
                            {connector.message}
                          </span>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </PopoverContent>
        </Popover>
        {!isHealthy ? (
          <span className="avrel-connector-status-bar__pill-status">
            <span>{status.label}</span>
            {transportStatus === "reconnecting" && reconnectAttempt !== undefined ? (
              <span>Attempt {reconnectAttempt}</span>
            ) : null}
          </span>
        ) : (
          <span className="avrel-visually-hidden">
            {kind ? `${kind} · ` : ""}
            {status.label}
            {latencyMs !== undefined ? ` ${Math.round(latencyMs)} ms` : ""}
          </span>
        )}
        {!isHealthy ? (
          <Button
            size="sm"
            variant="default"
            disabled={!onReconnect || transportStatus === "connecting"}
            onClick={onReconnect}
          >
            Reconnect
          </Button>
        ) : null}
      </div>
    );
  },
);
