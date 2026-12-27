"use client";

import { Button, Input, Select } from "@avrel/ui/primitives";
import { ErrorBanner, StatusBadge } from "@avrel/ui/primitives";
import type { LiveTransport } from "../lib/backend";

export type ConnectionView =
  | { kind: "replay" }
  | { kind: "checking" }
  | { kind: "live"; runtime: string; mode: string }
  | { kind: "fallback"; message: string };

export function BackendSwitcher({
  url,
  onUrlChange,
  transport,
  onTransportChange,
  connection,
  onConnect,
  onReplay,
}: {
  url: string;
  onUrlChange: (url: string) => void;
  transport: LiveTransport;
  onTransportChange: (transport: LiveTransport) => void;
  connection: ConnectionView;
  onConnect: () => void;
  onReplay: () => void;
}) {
  const live = connection.kind === "live";
  return (
    <section className="backend-switcher panel" aria-labelledby="backend-heading">
      <div className="backend-switcher__heading">
        <h2 id="backend-heading">Data source</h2>
        <ConnectionBadge connection={connection} />
      </div>
      <div className="actions" role="group" aria-label="Data source">
        <Button
          aria-pressed={!live && connection.kind !== "checking"}
          variant={!live && connection.kind !== "checking" ? "primary" : "default"}
          onClick={onReplay}
        >
          Replay mode
        </Button>
        <Button
          aria-pressed={live || connection.kind === "checking"}
          variant={live || connection.kind === "checking" ? "primary" : "default"}
          disabled={connection.kind === "checking"}
          onClick={onConnect}
        >
          {connection.kind === "checking" ? "Connecting…" : "Live backend"}
        </Button>
      </div>
      <form
        className="backend-switcher__form"
        onSubmit={(e) => {
          e.preventDefault();
          onConnect();
        }}
      >
        <label className="field backend-switcher__url" htmlFor="backend-url">
          <span>Backend URL</span>
          <Input
            id="backend-url"
            type="url"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            value={url}
            onChange={(e) => onUrlChange(e.target.value)}
            placeholder="http://localhost:8000"
            required
          />
        </label>
        <label className="field" htmlFor="backend-transport">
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
        <Button type="submit" disabled={connection.kind === "checking"}>
          {live ? "Reconnect" : "Connect"}
        </Button>
      </form>
      {connection.kind === "fallback" ? (
        <ErrorBanner>{connection.message} Showing deterministic replay instead.</ErrorBanner>
      ) : null}
      {connection.kind === "live" ? (
        <p className="muted" role="status">
          Connected to {connection.runtime} ({connection.mode}) over{" "}
          {transport === "ws" ? "WebSocket" : "SSE + POST"}.
        </p>
      ) : null}
    </section>
  );
}

function ConnectionBadge({ connection }: { connection: ConnectionView }) {
  switch (connection.kind) {
    case "replay":
      return <StatusBadge>Local replay · no API key</StatusBadge>;
    case "checking":
      return (
        <StatusBadge tone="running" pulse>
          Checking backend
        </StatusBadge>
      );
    case "live":
      return <StatusBadge tone="success">Live</StatusBadge>;
    case "fallback":
      return <StatusBadge tone="warn">Replay fallback</StatusBadge>;
  }
}
