"use client";

import { BroadcastIcon } from "@phosphor-icons/react/Broadcast";
import { ErrorBanner, Input, Select } from "@avrel/ui/primitives";
import { useEffect, useRef, useState } from "react";
import type { BackendHealth, LiveTransport } from "../lib/backend";

export type ConnectionView =
  | { kind: "replay" }
  | { kind: "checking" }
  | ({ kind: "live" } & BackendHealth)
  | { kind: "fallback"; message: string };

export function BackendSwitcher({
  connection,
  url,
  transport,
  onUrlChange,
  onTransportChange,
  onReplay,
  onConnect,
}: {
  connection: ConnectionView;
  url: string;
  transport: LiveTransport;
  onUrlChange: (url: string) => void;
  onTransportChange: (transport: LiveTransport) => void;
  onReplay: () => void;
  onConnect: () => void;
}) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);
  const live = connection.kind === "live";

  useEffect(() => {
    if (!popoverOpen) return;
    function onDown(e: MouseEvent) {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setPopoverOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setPopoverOpen(false);
    }
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [popoverOpen]);

  const statusText =
    connection.kind === "live"
      ? `Live · ${transport === "ws" ? "WebSocket" : "SSE"}`
      : connection.kind === "checking"
        ? "Checking backend…"
        : connection.kind === "fallback"
          ? "Replay fallback"
          : "Replay · Local trace";

  const statusTone =
    connection.kind === "live"
      ? "ok"
      : connection.kind === "checking"
        ? "live"
        : connection.kind === "fallback"
          ? "warn"
          : "idle";

  return (
    <section className="ws-topbar" aria-label="Workspace connection mode">
      <div className="ws-topbar__left">
        <div className="segmented" role="group" aria-label="Workspace mode">
          <button
            type="button"
            className="segmented__btn"
            aria-pressed={!live && connection.kind !== "checking"}
            data-active={!live && connection.kind !== "checking" ? "true" : undefined}
            onClick={() => {
              setPopoverOpen(false);
              onReplay();
            }}
          >
            Replay
          </button>
          <button
            type="button"
            className="segmented__btn"
            aria-pressed={live || connection.kind === "checking"}
            data-active={live || connection.kind === "checking" ? "true" : undefined}
            onClick={() => {
              if (!live) setPopoverOpen(true);
            }}
          >
            Live backend
          </button>
        </div>

        <span className={"ws-status-pill ws-status-pill--" + statusTone} role="status">
          <span className={"status-dot status-dot--" + statusTone} aria-hidden="true" />
          {statusText}
        </span>
      </div>

      <div className="ws-topbar__right" ref={popRef}>
        <button
          type="button"
          className="btn-chassis btn-chassis--outline btn-chassis--sm"
          aria-expanded={popoverOpen}
          aria-haspopup="dialog"
          onClick={() => setPopoverOpen((v) => !v)}
        >
          <BroadcastIcon size={16} weight="regular" aria-hidden="true" />
          Backend config
        </button>

        {popoverOpen ? (
          <div className="ws-popover" role="dialog" aria-label="Live backend configuration">
            <div className="ws-popover__head">
              <strong>Live backend</strong>
              <span className="ws-popover__hint">Connect FastAPI / SSE / WS</span>
            </div>
            <form
              className="ws-popover__form"
              onSubmit={(event) => {
                event.preventDefault();
                setPopoverOpen(false);
                onConnect();
              }}
            >
              <label className="ws-field" htmlFor="backend-url">
                <span>Backend URL</span>
                <Input
                  id="backend-url"
                  type="url"
                  inputMode="url"
                  autoComplete="url"
                  spellCheck={false}
                  value={url}
                  onChange={(e) => onUrlChange(e.target.value)}
                  placeholder="https://api.avrelkit.com"
                  required
                />
              </label>
              <label className="ws-field" htmlFor="backend-transport">
                <span>Transport</span>
                <Select
                  id="backend-transport"
                  value={transport}
                  onChange={(e) => onTransportChange(e.target.value === "ws" ? "ws" : "sse")}
                >
                  <option value="sse">SSE + POST</option>
                  <option value="ws">WebSocket</option>
                </Select>
              </label>
              <div className="ws-popover__actions">
                <button
                  type="button"
                  className="btn-chassis btn-chassis--grey btn-chassis--sm"
                  onClick={() => setPopoverOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-chassis btn-chassis--primary btn-chassis--sm"
                  disabled={connection.kind === "checking"}
                >
                  {live ? "Reconnect" : "Connect"}
                </button>
              </div>
            </form>
          </div>
        ) : null}
      </div>

      {connection.kind === "fallback" ? (
        <div className="ws-topbar__error">
          <ErrorBanner>{connection.message} Showing deterministic replay instead.</ErrorBanner>
        </div>
      ) : null}
    </section>
  );
}
