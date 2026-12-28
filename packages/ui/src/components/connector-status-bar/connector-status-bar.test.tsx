import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { event } from "../../../tests/connected-helpers.js";
import { expectAccessible } from "../../../tests/helpers.js";
import { expectThemed, renderConnected } from "../../../tests/phase4-helpers.js";
import { ConnectedConnectorStatusBar, mapTransportStatus } from "./connected.js";
import { ConnectorStatusBar, type ConnectorHealth } from "./index.js";

const connectors: ConnectorHealth[] = [
  { id: "github", name: "GitHub", status: "connected", latency_ms: 42 },
  { id: "slack", name: "Slack", status: "degraded", message: "Slow responses" },
  { id: "drive", status: "offline" },
];

describe("ConnectorStatusBar", () => {
  it("announces transport status and opens connector health details", async () => {
    render(
      <ConnectorStatusBar
        transportStatus="connected"
        transportKind="sse"
        connectors={connectors}
        latencyMs={18.4}
      />,
    );
    const status = screen.getByRole("status", { name: "Connection status" });
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.textContent).toContain("SSE · Connected");
    expect(status.textContent).toContain("18 ms");
    expect(screen.queryByRole("button", { name: "Reconnect" })).toBeNull();

    const trigger = screen.getByRole("button", { name: "Connectors 1/3" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    act(() => trigger.focus());
    fireEvent.click(trigger);
    const popover = await screen.findByRole("dialog", { name: "Connector health" });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(popover.closest("[data-avrel-portal-root]")?.parentElement).toBe(document.body);
    expect(popover.textContent).toContain("GitHub");
    expect(popover.textContent).toContain("42 ms");
    expect(popover.textContent).toContain("Slow responses");
    expect(popover.textContent).toContain("drive");
    await expectAccessible();
    fireEvent.keyDown(document.activeElement ?? popover, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("allows reconnecting when offline or reconnecting", () => {
    const onReconnect = vi.fn();
    const { rerender } = render(
      <ConnectorStatusBar
        transportStatus="reconnecting"
        transportKind="ws"
        reconnectAttempt={2}
        onReconnect={onReconnect}
      />,
    );
    expect(screen.getByText("Attempt 2")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Reconnect" }));
    expect(onReconnect).toHaveBeenCalledOnce();
    rerender(<ConnectorStatusBar transportStatus="connecting" onReconnect={onReconnect} />);
    expect((screen.getByRole("button", { name: "Reconnect" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    rerender(<ConnectorStatusBar transportStatus="offline" />);
    expect((screen.getByRole("button", { name: "Reconnect" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("shows an empty connector list and escapes connector messages", async () => {
    const { rerender } = render(<ConnectorStatusBar transportStatus="connected" />);
    fireEvent.click(screen.getByRole("button", { name: "Connectors 0/0" }));
    expect(await screen.findByText("No connectors reported.")).toBeDefined();
    rerender(
      <ConnectorStatusBar
        transportStatus="connected"
        connectors={[{ id: "x", status: "offline", message: '<img src=x onerror="alert(1)">' }]}
      />,
    );
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText('<img src=x onerror="alert(1)">')).toBeDefined();
  });

  it("maps transport states", () => {
    expect(mapTransportStatus("open")).toBe("connected");
    expect(mapTransportStatus("connecting")).toBe("connecting");
    expect(mapTransportStatus("reconnecting")).toBe("reconnecting");
    expect(mapTransportStatus("degraded")).toBe("degraded");
    expect(mapTransportStatus("idle")).toBe("idle");
    expect(mapTransportStatus("closed")).toBe("idle");
    expect(mapTransportStatus("closed", false)).toBe("idle");
    expect(mapTransportStatus("closed", true)).toBe("offline");
    expect(mapTransportStatus("error")).toBe("offline");
  });

  it("shows Ready instead of Offline after graceful post-run.end SSE closure", async () => {
    const { store } = renderConnected(
      [
        event(
          "run.start",
          1,
          { input_message_id: "input_done", connectors: [connectors[0]!] },
          { run_id: "run_done" },
        ),
        event("run.end", 2, { status: "completed" }, { run_id: "run_done" }),
      ],
      <ConnectedConnectorStatusBar />,
    );
    act(() => store.setTransportStatus("closed"));
    const status = await screen.findByRole("status", { name: "Connection status" });
    expect(status.getAttribute("data-state")).toBe("idle");
    expect(status.textContent).toContain("Ready");
    expect(status.textContent).not.toContain("Offline");
    expect(screen.queryByRole("button", { name: "Reconnect" })).toBeNull();
  });

  it("reads connected health and reconnects the transport", async () => {
    const { store, transport } = renderConnected(
      [event("run.start", 1, { input_message_id: "input_2", connectors }, { run_id: "run_2" })],
      <ConnectedConnectorStatusBar />,
    );
    act(() => store.setTransportStatus("open"));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Connected"));
    fireEvent.click(screen.getByRole("button", { name: "Connectors 1/3" }));
    expect(await screen.findByText("GitHub")).toBeDefined();

    act(() => {
      store.applyEvent(
        event(
          "run.start",
          1,
          {
            input_message_id: "input_3",
            connectors: [{ id: "calendar", name: "Calendar", status: "offline" }],
          },
          { run_id: "run_3" },
        ),
      );
    });
    expect(await screen.findByText("Calendar")).toBeDefined();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    const reconnect = vi.spyOn(transport, "reconnect");
    act(() => store.setTransportStatus("closed"));
    fireEvent.click(await screen.findByRole("button", { name: "Reconnect" }));
    expect(reconnect).toHaveBeenCalledOnce();
  });

  it("renders across all themes", async () => {
    await expectThemed(
      <ConnectorStatusBar transportStatus="connected" connectors={connectors} />,
      "connector-status-bar",
    );
  });
});
