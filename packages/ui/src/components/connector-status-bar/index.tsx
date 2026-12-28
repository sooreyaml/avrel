"use client";

import type { ConnectorHealth } from "@avrel/protocol";
import { forwardRef, useCallback, useState, type CSSProperties } from "react";

import { cn } from "../../lib/cn.js";
import type { AvrelElementProps } from "../../lib/interaction.js";
import { Button } from "../../primitives/controls.js";
import { Icon, type IconName } from "../../primitives/icons.js";
import { Popover, PopoverContent, PopoverTrigger } from "../../primitives/popover.js";
import { StatusBadge, type StatusTone } from "../../primitives/surface.js";

export type AvrelConnectorTransportStatus =
  "idle" | "connected" | "connecting" | "reconnecting" | "degraded" | "offline";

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
  idle: { label: "Ready", tone: "neutral" },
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

function connectorIcon(connector: ConnectorHealth | undefined): IconName {
  if (!connector) return "plug";
  const key = (connector.id + " " + (connector.name ?? "")).toLowerCase();
  if (/github|gitlab/.test(key)) return "github";
  if (/(^|[\s_-])(ci|actions|pipeline|build)([\s_-]|$)/.test(key)) return "terminal";
  if (/git/.test(key)) return "git";
  if (/mail/.test(key)) return "mail";
  if (/slack|chat/.test(key)) return "chat";
  if (/drive|file|storage/.test(key)) return "file";
  return "plug";
}

interface Placement {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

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
    const isHealthy = transportStatus === "connected" || transportStatus === "idle";
    const partial = isHealthy && connectors.length > 0 && healthy < connectors.length;
    const allOffline =
      connectors.length > 0 && connectors.every((connector) => connector.status === "offline");
    const tone: StatusTone = partial
      ? allOffline
        ? "error"
        : "warn"
      : transportStatus === "idle" && connectors.length > 0 && healthy === connectors.length
        ? "success"
        : status.tone;
    const [placement, setPlacement] = useState<Placement>({
      top: 12,
      right: 12,
      bottom: 12,
      left: 12,
    });
    const measure = useCallback((element: HTMLElement | null) => {
      if (!element) return;
      const margin = 12;
      const width = document.documentElement.clientWidth || window.innerWidth;
      const boundary = element.closest<HTMLElement>("[data-avrel-popover-boundary], main");
      let left = margin;
      let right = margin;
      if (boundary) {
        const rect = boundary.getBoundingClientRect();
        if (rect.width >= Math.min(320, width - margin * 2)) {
          left = Math.max(margin, rect.left + 8);
          right = Math.max(margin, width - rect.right + 8);
        }
      }
      let top = margin;
      const header = document.querySelector<HTMLElement>("[data-avrel-sticky-header]");
      if (header) top = Math.max(top, header.getBoundingClientRect().bottom + 8);
      setPlacement((previous) =>
        previous.top === top &&
        previous.right === right &&
        previous.left === left &&
        previous.bottom === margin
          ? previous
          : { top, right, bottom: margin, left },
      );
    }, []);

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
            <button
              type="button"
              className="avrel-connector-status-bar__pill"
              onPointerDown={(event) => measure(event.currentTarget)}
              onFocus={(event) => measure(event.currentTarget)}
              onClick={(event) => measure(event.currentTarget)}
            >
              <span className="avrel-connector-status-bar__icons" aria-hidden="true">
                {Array.from({ length: Math.max(1, Math.min(3, connectors.length)) }).map((_, i) => (
                  <span key={i} className="avrel-connector-status-bar__icon-chip">
                    <Icon name={connectorIcon(connectors[i])} size={16} />
                  </span>
                ))}
              </span>
              <span className="avrel-connector-status-bar__pill-text">
                Connectors {healthy}/{connectors.length}
              </span>
              <span
                className="avrel-connector-status-bar__dot"
                data-tone={tone}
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
            align="start"
            side="bottom"
            avoidCollisions
            collisionPadding={placement}
            style={
              {
                "--avrel-connector-popover-max":
                  "calc(100vw - " + (placement.left + placement.right) + "px)",
              } as CSSProperties
            }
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
                        <Icon name={connectorIcon(connector)} size={16} />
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
            {partial
              ? ", " +
                (connectors.length - healthy) +
                " of " +
                connectors.length +
                " connectors need attention"
              : ""}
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
